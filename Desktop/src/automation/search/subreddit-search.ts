import type { Page } from 'puppeteer-core';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface SubredditInfo {
  name: string;
  url: string;
  subscribers: number;
  type: string;
  nsfw: boolean;
  description: string;
  query: string;
}

export interface SearchOptions {
  minSubscribers: number;
  maxPages: number;
  delayMs: number;
}

async function redditJson(page: Page, path: string): Promise<unknown> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await page.evaluate(async (p: string) => {
      const r = await fetch(p, { credentials: 'include' });
      return { status: r.status, text: await r.text() };
    }, path);

    if (res.status === 200) return JSON.parse(res.text);
    if (res.status === 429) {
      await pause(60000);
      continue;
    }
    throw new Error(`Reddit returned ${res.status} for ${path}`);
  }
  throw new Error(`Failed after 3 attempts (429) for ${path}`);
}

export async function searchSubreddits(
  page: Page,
  queries: string[],
  options: SearchOptions
): Promise<SubredditInfo[]> {
  const found = new Map<string, SubredditInfo>();

  for (const q of queries) {
    let after: string | null = null;
    for (let i = 0; i < options.maxPages; i++) {
      const path = `/subreddits/search.json?q=${encodeURIComponent(q)}&limit=100`
        + (after ? `&after=${after}` : '');
      const json = await redditJson(page, path) as any;

      for (const { data: s } of json.data.children) {
        found.set(s.display_name.toLowerCase(), {
          name: s.display_name,
          url: `https://www.reddit.com/r/${s.display_name}/`,
          subscribers: s.subscribers ?? 0,
          type: s.subreddit_type,
          nsfw: s.over18,
          description: (s.public_description || '').replace(/\s+/g, ' ').slice(0, 150),
          query: q,
        });
      }

      after = json.data.after;
      await pause(options.delayMs);
      if (!after) break;
    }
  }

  return [...found.values()]
    .filter((s) => s.type === 'public' && !s.nsfw && s.subscribers >= options.minSubscribers)
    .sort((a, b) => b.subscribers - a.subscribers);
}

export async function getSubredditAbout(page: Page, name: string): Promise<{
  ok: boolean;
  name?: string;
  subscribers?: number;
  requiresLink?: boolean;
  error?: string;
}> {
  try {
    const json = await redditJson(page, `/r/${encodeURIComponent(name)}/about.json`) as any;
    const d = json?.data;
    if (!d?.display_name) return { ok: false, error: 'Unexpected response' };
    return {
      ok: true,
      name: d.display_name,
      subscribers: d.subscribers ?? 0,
      requiresLink: d.submission_type === 'link',
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}

export async function getPostRequirements(page: Page, name: string): Promise<{
  ok: boolean;
  rules?: Record<string, unknown>;
  error?: string;
}> {
  try {
    const rules = await redditJson(page, `/api/v1/${encodeURIComponent(name)}/post_requirements.json`);
    return { ok: true, rules: rules as Record<string, unknown> };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unknown error' };
  }
}
