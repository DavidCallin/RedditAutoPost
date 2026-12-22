import { prisma } from '@/lib/db';
import { launchBrowser } from './browser';
import { findBrowserByUsername } from './browser-registry';
import { enregistrerRetraitReddit } from './protection';
import { annulerCampagnesDuCompte } from './campaign-runner';
import type { Browser, Page } from 'puppeteer-core';

/** État d'un post Reddit, tel que l'outil le classe */
export type PostState =
  | 'live'            // en ligne
  | 'locked'          // en ligne mais commentaires verrouillés
  | 'removed_mod'     // retiré par un modérateur
  | 'removed_automod' // filtré par l'AutoModerator
  | 'removed_spam'    // retiré par Reddit (filtre anti-spam, admins)
  | 'deleted';        // supprimé par l'auteur

export const REMOVED_STATES: PostState[] = ['removed_mod', 'removed_automod', 'removed_spam', 'deleted'];

export const STATE_LABELS: Record<PostState, string> = {
  live: 'En ligne',
  locked: 'Verrouillé',
  removed_mod: 'Retiré (modérateur)',
  removed_automod: 'Filtré (AutoMod)',
  removed_spam: 'Retiré (Reddit / spam)',
  deleted: 'Supprimé',
};

interface RedditPostData {
  score: number;
  upvoteRatio: number;
  numComments: number;
  state: PostState;
  over18: boolean;
}

/**
 * Relevés après publication. Si un relevé a été manqué (serveur éteint),
 * seul le plus récent relevé échu est pris : pas de rattrapage avec des étiquettes fausses.
 */
export const CHECK_WINDOWS = [
  { type: '15m', delayMs: 15 * 60 * 1000 },
  { type: '1h', delayMs: 60 * 60 * 1000 },
  { type: '3h', delayMs: 3 * 60 * 60 * 1000 },
  { type: '6h', delayMs: 6 * 60 * 60 * 1000 },
  { type: '12h', delayMs: 12 * 60 * 60 * 1000 },
  { type: '24h', delayMs: 24 * 60 * 60 * 1000 },
  { type: '48h', delayMs: 48 * 60 * 60 * 1000 },
  { type: '7d', delayMs: 7 * 24 * 60 * 60 * 1000 },
] as const;

const MAX_AGE_MS = 8 * 24 * 60 * 60 * 1000;
const MAX_CHECKS_PER_TICK = 30;

/** Déduit l'état d'un post à partir des champs de l'API JSON Reddit */
export function stateFromPost(post: any): PostState {
  const cat: string | null = post?.removed_by_category ?? null;
  if (cat === 'deleted' || cat === 'author' || post?.author === '[deleted]') return 'deleted';
  if (cat === 'automod_filtered') return 'removed_automod';
  if (cat === 'moderator' || post?.removed === true || post?.banned_by) return 'removed_mod';
  if (cat) return 'removed_spam'; // reddit, anti_evil_ops, content_takedown, copyright_takedown…
  if (post?.selftext === '[removed]') return 'removed_mod';
  if (post?.locked) return 'locked';
  return 'live';
}

async function fetchPostJson(page: Page, jsonUrl: string, anonymous: boolean): Promise<any | null> {
  return page.evaluate(async (url, anon) => {
    try {
      const r = await fetch(url, { credentials: anon ? 'omit' : 'include' });
      if (r.status !== 200) return null;
      const data = await r.json();
      const listing = Array.isArray(data) ? data[0] : data;
      return listing?.data?.children?.[0]?.data ?? null;
    } catch { return null; }
  }, jsonUrl, anonymous);
}

async function scrapePostStats(page: Page, publishedUrl: string): Promise<RedditPostData | null> {
  try {
    const { pathname } = new URL(publishedUrl);
    const jsonUrl = `https://www.reddit.com${pathname.replace(/\/+$/, '')}.json?raw_json=1`;

    if (!page.url().startsWith('https://www.reddit.com')) {
      await page.goto('https://www.reddit.com/robots.txt', { waitUntil: 'domcontentloaded', timeout: 20000 });
    }

    // Vue de l'auteur : chiffres complets
    const post = await fetchPostJson(page, jsonUrl, false);
    if (!post) return null;

    let state = stateFromPost(post);

    // Vue anonyme : l'auteur voit souvent son post normalement alors qu'il est
    // retiré pour tout le monde (filtre anti-spam). On vérifie sans cookies.
    if (state === 'live' || state === 'locked') {
      await new Promise(r => setTimeout(r, 1000));
      const publicPost = await fetchPostJson(page, jsonUrl, true);
      if (publicPost) {
        const publicState = stateFromPost(publicPost);
        if (REMOVED_STATES.includes(publicState)) state = publicState;
      }
    }

    return {
      score: post.score ?? 0,
      upvoteRatio: post.upvote_ratio ?? 0,
      numComments: post.num_comments ?? 0,
      state,
      over18: post.over_18 === true,
    };
  } catch {
    return null;
  }
}

/** Dernière fenêtre de relevé échue pour une publication, ou null */
export function dueWindow(executedAt: Date, done: Set<string>, now: number): string | null {
  const elapsed = now - executedAt.getTime();
  let latest: string | null = null;
  for (const w of CHECK_WINDOWS) {
    if (elapsed >= w.delayMs) latest = w.type;
  }
  return latest && !done.has(latest) ? latest : null;
}

export async function checkPostPerformances(): Promise<void> {
  const now = Date.now();

  const publications = await prisma.publication.findMany({
    where: {
      status: 'published',
      publishedUrl: { not: '' },
      executedAt: { not: null, gte: new Date(now - MAX_AGE_MS) },
    },
    select: {
      id: true,
      publishedUrl: true,
      executedAt: true,
      postState: true,
      campaignId: true,
      accountId: true,
      subreddit: { select: { name: true } },
      account: { select: { username: true } },
      campaign: { select: { userId: true } },
      trackers: { select: { checkType: true } },
    },
    orderBy: { executedAt: 'asc' },
  });

  const due = publications
    .map(p => ({ pub: p, checkType: dueWindow(p.executedAt!, new Set(p.trackers.map(t => t.checkType)), now) }))
    .filter((d): d is { pub: typeof publications[number]; checkType: string } => d.checkType !== null)
    .slice(0, MAX_CHECKS_PER_TICK);

  if (due.length === 0) return;

  const byAccount = new Map<string, typeof due>();
  for (const d of due) {
    const list = byAccount.get(d.pub.account.username) || [];
    list.push(d);
    byAccount.set(d.pub.account.username, list);
  }

  for (const [username, items] of byAccount) {
    let browser: Browser | null = null;
    let shouldClose = false;

    try {
      const existing = findBrowserByUsername(username);
      if (existing) {
        browser = existing.browser;
      } else {
        browser = await launchBrowser(username, { headless: true });
        shouldClose = true;
      }

      const page = await browser.newPage();

      for (const { pub, checkType } of items) {
        const stats = await scrapePostStats(page, pub.publishedUrl);
        if (!stats) continue;

        await prisma.postTracker.create({
          data: {
            publicationId: pub.id,
            score: stats.score,
            upvoteRatio: stats.upvoteRatio,
            numComments: stats.numComments,
            state: stats.state,
            over18: stats.over18,
            checkType,
          },
        });

        const wasRemoved = REMOVED_STATES.includes(pub.postState as PostState);
        const vientDEtreRetire = REMOVED_STATES.includes(stats.state) && !wasRemoved;
        await prisma.publication.update({
          where: { id: pub.id },
          data: {
            postState: stats.state, nsfwConfirmed: stats.over18, lastCheckedAt: new Date(),
            ...(vientDEtreRetire ? { removedAt: new Date() } : {}),
          },
        });

        // Alerte : le post vient de passer à l'état retiré / supprimé
        if (vientDEtreRetire) {
          await prisma.executionLog.create({
            data: {
              campaignId: pub.campaignId,
              publicationId: pub.id,
              userId: pub.campaign.userId,
              level: 'error',
              event: 'post:removed',
              message: `Post ${STATE_LABELS[stats.state].toLowerCase()} sur r/${pub.subreddit.name} (relevé ${checkType}) — ${pub.publishedUrl}`,
            },
          });

          // Retraits répétés par les filtres de Reddit : pause du compte
          if (stats.state === 'removed_spam' && await enregistrerRetraitReddit(pub.accountId)) {
            const stoppees = annulerCampagnesDuCompte(pub.accountId);
            const compte = await prisma.redditAccount.findUnique({ where: { id: pub.accountId }, select: { pauseReason: true } });
            await prisma.executionLog.create({
              data: {
                campaignId: pub.campaignId,
                userId: pub.campaign.userId,
                level: 'error',
                event: 'account:paused',
                message: `u/${username} mis en pause : ${compte?.pauseReason ?? ''}${stoppees ? ` ${stoppees} campagne(s) en cours arrêtée(s).` : ''}`,
              },
            });
          }
        }

        await new Promise(r => setTimeout(r, 2000));
      }

      await page.close();
    } catch {
      // browser/scraping error — will retry next tick
    } finally {
      if (shouldClose) {
        await browser?.close();
      }
    }
  }
}
