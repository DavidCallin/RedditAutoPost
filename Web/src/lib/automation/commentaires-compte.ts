import type { Page } from 'puppeteer-core';
import { prisma } from '@/lib/db';
import { redditJson } from './subreddit-rules';

/**
 * Commentaires écrits avec un compte Reddit, relus sur son profil (lecture seule) pour
 * l'historique d'activité. L'app ne publie aucun commentaire ici.
 */

export const JOURS_MAX_IMPORT = 30;
/** Pages de 100 commentaires lues au plus par import (IP partagée) */
const PAGES_MAX = 3;

export interface CommentaireLu {
  redditId: string;
  postId: string;
  subreddit: string;
  postTitle: string;
  permalink: string;
  body: string;
  score: number;
  state: 'live' | 'removed' | 'deleted';
  postedAt: Date;
}

/** Commentaires d'un listing /user/<nom>/comments.json postés depuis `depuisMs` */
export function extraireCommentaires(children: any[], depuisMs: number): { commentaires: CommentaireLu[]; plusAncienAtteint: boolean } {
  const commentaires: CommentaireLu[] = [];
  let plusAncienAtteint = false;
  for (const c of children || []) {
    const d = c?.data;
    if (c?.kind !== 't1' || !d?.id) continue;
    const postedAt = (d.created_utc || 0) * 1000;
    if (!postedAt) continue;
    if (postedAt < depuisMs) {
      plusAncienAtteint = true;
      continue;
    }
    const texte = String(d.body ?? '');
    const state = texte === '[removed]' || d.removed || d.banned_by ? 'removed' : texte === '[deleted]' ? 'deleted' : 'live';
    commentaires.push({
      redditId: d.id,
      postId: String(d.link_id || '').replace(/^t3_/, ''),
      subreddit: String(d.subreddit || ''),
      postTitle: String(d.link_title || '').slice(0, 400),
      permalink: d.permalink ? `https://www.reddit.com${d.permalink}` : `https://www.reddit.com/comments/${String(d.link_id || '').replace(/^t3_/, '')}/_/${d.id}`,
      body: texte.slice(0, 500),
      score: Number.isFinite(d.score) ? d.score : 0,
      state,
      postedAt: new Date(postedAt),
    });
  }
  return { commentaires, plusAncienAtteint };
}

export interface BilanImport {
  lus: number;
  nouveaux: number;
  /** Posts de « À commenter » passés à « commenté » */
  ciblesCommentees: number;
  depuis: Date;
}

/**
 * Lit les commentaires récents du compte (page ouverte sur old.reddit.com) et les enregistre.
 * Les posts proposés dans « À commenter » où le compte a commenté passent à « commenté ».
 */
export async function importerCommentaires(
  page: Page,
  account: { id: string; username: string; userId: string },
  jours: number,
): Promise<BilanImport> {
  const depuis = new Date(Date.now() - Math.min(Math.max(jours, 1), JOURS_MAX_IMPORT) * 24 * 3600_000);
  const lus: CommentaireLu[] = [];
  let after = '';
  for (let i = 0; i < PAGES_MAX; i++) {
    if (i > 0) await new Promise(r => setTimeout(r, 1500));
    const listing = await redditJson(
      page,
      `/user/${encodeURIComponent(account.username)}/comments.json?sort=new&limit=100&raw_json=1${after ? `&after=${after}` : ''}`,
    );
    const { commentaires, plusAncienAtteint } = extraireCommentaires(listing?.data?.children ?? [], depuis.getTime());
    lus.push(...commentaires);
    after = listing?.data?.after || '';
    if (plusAncienAtteint || !after) break;
  }

  let nouveaux = 0;
  for (const c of lus) {
    const existant = await prisma.redditComment.findUnique({
      where: { accountId_redditId: { accountId: account.id, redditId: c.redditId } },
      select: { id: true },
    });
    if (existant) {
      await prisma.redditComment.update({
        where: { id: existant.id },
        data: { score: c.score, state: c.state, body: c.body, postTitle: c.postTitle },
      });
    } else {
      await prisma.redditComment.create({ data: { ...c, accountId: account.id } });
      nouveaux++;
    }
  }

  const postIds = [...new Set(lus.map(c => c.postId).filter(Boolean))];
  const { count: ciblesCommentees } = postIds.length
    ? await prisma.commentTarget.updateMany({
        where: { userId: account.userId, postId: { in: postIds }, status: { not: 'commente' } },
        data: { status: 'commente' },
      })
    : { count: 0 };

  return { lus: lus.length, nouveaux, ciblesCommentees, depuis };
}
