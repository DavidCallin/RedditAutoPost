import { type Page } from 'puppeteer-core';
import { prisma } from '@/lib/db';

export interface FlairOption {
  id: string;
  text: string;
  textEditable: boolean;
  type: string;
}

export interface SubredditInfo {
  name: string;
  subscribers: number;
  submissionType: string;
  isNsfw: boolean;
  isAccessible: boolean;
  flairRequired: boolean;
  titleRequired: string[];
  titleBlacklist: string[];
  rules: any[];
  postingRules: any;
  flairs: FlairOption[];
}

export async function fetchSubredditRules(page: Page, subredditName: string): Promise<SubredditInfo | null> {
  const about = await page.evaluate(async (sub) => {
    try {
      const r = await fetch(`/r/${sub}/about.json`, { credentials: 'include' });
      if (r.status !== 200) return null;
      const data = await r.json();
      const d = data?.data;
      if (!d?.display_name) return null;
      return {
        name: d.display_name,
        subscribers: d.subscribers ?? 0,
        submissionType: d.submission_type ?? 'any',
        isNsfw: d.over18 ?? false,
      };
    } catch { return null; }
  }, subredditName);

  if (!about) return null;

  await new Promise(r => setTimeout(r, 1000));

  const requirements = await page.evaluate(async (sub) => {
    try {
      const r = await fetch(`/api/v1/${sub}/post_requirements.json`, { credentials: 'include' });
      if (r.status !== 200) return null;
      return await r.json();
    } catch { return null; }
  }, subredditName);

  await new Promise(r => setTimeout(r, 1000));

  const rules = await page.evaluate(async (sub) => {
    try {
      const r = await fetch(`/r/${sub}/about/rules.json`, { credentials: 'include' });
      if (r.status !== 200) return [];
      const data = await r.json();
      return (data?.rules || []).map((rule: any) => ({
        title: rule.short_name,
        description: (rule.description || '').slice(0, 500),
        kind: rule.kind,
      }));
    } catch { return []; }
  }, subredditName);

  await new Promise(r => setTimeout(r, 1000));

  const flairs = await page.evaluate(async (sub) => {
    try {
      const r = await fetch(`/r/${sub}/api/link_flair_v2.json`, { credentials: 'include' });
      if (r.status !== 200) return [];
      const data = await r.json();
      if (!Array.isArray(data)) return [];
      return data.map((f: any) => ({
        id: f.id || '',
        text: f.text || '',
        textEditable: f.text_editable ?? false,
        type: f.type || 'text',
      })).filter((f: any) => f.id && f.text);
    } catch { return []; }
  }, subredditName);

  return {
    name: about.name,
    subscribers: about.subscribers,
    submissionType: about.submissionType,
    isNsfw: about.isNsfw,
    isAccessible: true,
    flairRequired: requirements?.is_flair_required ?? false,
    titleRequired: requirements?.title_required_strings ?? [],
    titleBlacklist: requirements?.title_blacklisted_strings ?? [],
    rules: rules || [],
    postingRules: requirements,
    flairs: flairs || [],
  };
}

export async function updateSubredditRules(subredditId: string, info: SubredditInfo): Promise<void> {
  await prisma.subreddit.update({
    where: { id: subredditId },
    data: {
      subscribers: info.subscribers,
      postType: info.submissionType,
      flairRequired: info.flairRequired,
      titleRequired: JSON.stringify(info.titleRequired),
      titleBlacklist: JSON.stringify(info.titleBlacklist),
      rules: JSON.stringify(info.rules),
      postingRules: JSON.stringify({ ...(info.postingRules || {}), flairs: info.flairs || [] }),
      accessibility: 'public',
      isAccessible: true,
      isNsfw: info.isNsfw,
      lastRulesCheck: new Date(),
      lastChecked: new Date(),
    },
  });
}

export async function searchSubreddits(page: Page, keywords: string, limit = 25): Promise<Array<{ name: string; subscribers: number; isNsfw: boolean; description: string }>> {
  const results = await page.evaluate(async (q, lim) => {
    try {
      const r = await fetch(`/subreddits/search.json?q=${encodeURIComponent(q)}&limit=${lim}&include_over_18=on`, { credentials: 'include' });
      if (r.status !== 200) return [];
      const data = await r.json();
      return (data?.data?.children || []).map((c: any) => ({
        name: c.data.display_name,
        subscribers: c.data.subscribers ?? 0,
        isNsfw: c.data.over18 ?? false,
        description: (c.data.public_description || '').slice(0, 200),
        type: c.data.subreddit_type,
      })).filter((s: any) => s.type === 'public');
    } catch { return []; }
  }, keywords, limit);

  return results;
}
