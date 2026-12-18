import type { Page } from 'puppeteer-core';
import { prisma } from '@/lib/db';
import { fetchSubredditRules, updateSubredditRules, searchSubreddits } from './subreddit-rules';

export const trackingSubredditSelect = {
  id: true, name: true, subscribers: true,
  postType: true, rules: true, postingRules: true,
  flairRequired: true, titleRequired: true, titleBlacklist: true,
  isAccessible: true, isNsfw: true, lastRulesCheck: true,
};

export type TrackStatus = 'created' | 'reactivated' | 'already' | 'not_found';

/**
 * Récupère les règles d'un subreddit, l'enregistre et le suit pour l'utilisateur.
 * La page doit être ouverte sur un domaine reddit.com (les fetch sont relatifs).
 */
export async function trackSubreddit(page: Page, userId: string, rawName: string) {
  const name = rawName.replace(/^r\//, '').trim().toLowerCase();
  const info = await fetchSubredditRules(page, name);
  if (!info) return { status: 'not_found' as TrackStatus, watch: null };

  let subreddit = await prisma.subreddit.findUnique({ where: { name: info.name.toLowerCase() } });
  if (!subreddit) {
    subreddit = await prisma.subreddit.create({ data: { name: info.name.toLowerCase() } });
  }
  await updateSubredditRules(subreddit.id, info);

  const existing = await prisma.subredditWatch.findUnique({
    where: { subredditId_userId: { subredditId: subreddit.id, userId } },
    include: { subreddit: { select: trackingSubredditSelect } },
  });

  if (existing?.active) return { status: 'already' as TrackStatus, watch: existing };

  if (existing) {
    const watch = await prisma.subredditWatch.update({
      where: { id: existing.id },
      data: { active: true },
      include: { subreddit: { select: trackingSubredditSelect } },
    });
    return { status: 'reactivated' as TrackStatus, watch };
  }

  const watch = await prisma.subredditWatch.create({
    data: { subredditId: subreddit.id, userId },
    include: { subreddit: { select: trackingSubredditSelect } },
  });
  return { status: 'created' as TrackStatus, watch };
}

export type NsfwFilter = 'all' | 'nsfw' | 'sfw';

export interface SubredditCandidate {
  name: string;
  subscribers: number;
  isNsfw: boolean;
  description: string;
  postsLast24h: number;
}

/** Découpe « redhead, ginger\nbangs » en mots-clés uniques (10 max). */
export function parseKeywords(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;\n]/)) {
    const kw = part.trim();
    if (kw.length < 2 || seen.has(kw.toLowerCase())) continue;
    seen.add(kw.toLowerCase());
    out.push(kw);
  }
  return out.slice(0, 10);
}

/** Nombre de posts publiés sur les dernières 24h (plafonné à 100 par l'API Reddit). */
async function countPostsLast24h(page: Page, subredditName: string): Promise<number> {
  return page.evaluate(async (sub) => {
    try {
      const r = await fetch(`/r/${sub}/new.json?limit=100`, { credentials: 'include' });
      if (r.status !== 200) return 0;
      const data = await r.json();
      const limite = Date.now() / 1000 - 86400;
      return (data?.data?.children || []).filter((c: any) => (c?.data?.created_utc ?? 0) > limite).length;
    } catch { return 0; }
  }, subredditName);
}

/**
 * Cherche les subreddits liés aux mots-clés et retourne les `count` plus grands et plus actifs.
 * Classement : rang par abonnés + rang par posts/24h (le plus petit total gagne),
 * égalité départagée par le nombre d'abonnés.
 */
export async function findTopSubreddits(
  page: Page,
  keywords: string[],
  count: number,
  nsfwFilter: NsfwFilter,
): Promise<SubredditCandidate[]> {
  const byName = new Map<string, SubredditCandidate>();

  for (const kw of keywords) {
    const results = await searchSubreddits(page, kw, 25);
    for (const r of results) {
      if (nsfwFilter === 'nsfw' && !r.isNsfw) continue;
      if (nsfwFilter === 'sfw' && r.isNsfw) continue;
      const key = r.name.toLowerCase();
      if (!byName.has(key)) byName.set(key, { ...r, postsLast24h: 0 });
    }
    await new Promise(res => setTimeout(res, 1000));
  }

  // On ne mesure l'activité que des plus gros candidats, pour limiter les requêtes
  const pool = [...byName.values()]
    .sort((a, b) => b.subscribers - a.subscribers)
    .slice(0, Math.min(count * 3, 30));

  for (const c of pool) {
    c.postsLast24h = await countPostsLast24h(page, c.name);
    await new Promise(res => setTimeout(res, 800));
  }

  const score = new Map<string, number>();
  [...pool].sort((a, b) => b.subscribers - a.subscribers)
    .forEach((c, i) => score.set(c.name, i));
  [...pool].sort((a, b) => b.postsLast24h - a.postsLast24h)
    .forEach((c, i) => score.set(c.name, (score.get(c.name) ?? 0) + i));

  return pool
    .sort((a, b) => (score.get(a.name)! - score.get(b.name)!) || b.subscribers - a.subscribers)
    .slice(0, count);
}
