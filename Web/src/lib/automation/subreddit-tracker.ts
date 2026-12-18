import { prisma } from '@/lib/db';
import { compteTracking } from './tracking-account';
import { launchBrowser } from './browser';
import { findBrowserByUsername } from './browser-registry';
import type { Browser, Page } from 'puppeteer-core';

interface SubredditStats {
  subscribers: number;
  activeUsers: number;
  postsLast24h: number;
  avgScore: number;
  avgComments: number;
  topPostingHours: number[];
}

async function scrapeSubredditAbout(page: Page, subredditName: string): Promise<{ subscribers: number; activeUsers: number } | null> {
  try {
    await page.goto(`https://www.reddit.com/r/${subredditName}/about.json`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    const bodyText = await page.evaluate(() => document.body?.innerText || '');
    if (!bodyText.trim().startsWith('{')) return null;

    const data = JSON.parse(bodyText);
    return {
      subscribers: data?.data?.subscribers ?? 0,
      activeUsers: data?.data?.accounts_active ?? data?.data?.active_user_count ?? 0,
    };
  } catch {
    return null;
  }
}

async function scrapeSubredditPosts(page: Page, subredditName: string): Promise<{
  postsLast24h: number;
  avgScore: number;
  avgComments: number;
  topPostingHours: number[];
} | null> {
  try {
    await page.goto(`https://www.reddit.com/r/${subredditName}/new.json?limit=100`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    const bodyText = await page.evaluate(() => document.body?.innerText || '');
    if (!bodyText.trim().startsWith('{')) return null;

    const data = JSON.parse(bodyText);
    const posts = data?.data?.children?.map((c: { data: Record<string, unknown> }) => c.data) ?? [];
    if (posts.length === 0) return null;

    const now = Date.now() / 1000;
    const oneDayAgo = now - 86400;

    const recentPosts = posts.filter((p: { created_utc?: number }) => (p.created_utc ?? 0) > oneDayAgo);
    const postsLast24h = recentPosts.length;

    const totalScore = posts.reduce((sum: number, p: { score?: number }) => sum + (p.score ?? 0), 0);
    const totalComments = posts.reduce((sum: number, p: { num_comments?: number }) => sum + (p.num_comments ?? 0), 0);
    const avgScore = posts.length > 0 ? totalScore / posts.length : 0;
    const avgComments = posts.length > 0 ? totalComments / posts.length : 0;

    const hourCounts = new Array(24).fill(0);
    for (const p of posts) {
      if (p.created_utc) {
        const hour = new Date((p.created_utc as number) * 1000).getHours();
        hourCounts[hour]++;
      }
    }

    const hourEntries = hourCounts.map((count: number, hour: number) => ({ hour, count }));
    hourEntries.sort((a: { count: number }, b: { count: number }) => b.count - a.count);
    const topPostingHours = hourEntries.slice(0, 5).map((e: { hour: number }) => e.hour);

    return { postsLast24h, avgScore, avgComments, topPostingHours };
  } catch {
    return null;
  }
}

export async function checkSubredditTracking(): Promise<void> {
  const watches = await prisma.subredditWatch.findMany({
    where: { active: true },
    include: {
      subreddit: { select: { name: true } },
      snapshots: { orderBy: { checkedAt: 'desc' }, take: 1 },
    },
  });

  if (watches.length === 0) return;

  const now = Date.now();
  const sixHoursMs = 6 * 60 * 60 * 1000;

  const dueWatches = watches.filter(w => {
    if (w.snapshots.length === 0) return true;
    return now - w.snapshots[0].checkedAt.getTime() >= sixHoursMs;
  });

  if (dueWatches.length === 0) return;

  // Un passage par utilisateur, avec le compte Reddit choisi sur la page Tracking
  const parUtilisateur = new Map<string, typeof dueWatches>();
  for (const w of dueWatches) {
    const liste = parUtilisateur.get(w.userId) ?? [];
    liste.push(w);
    parUtilisateur.set(w.userId, liste);
  }

  for (const [userId, groupe] of parUtilisateur) {
    const compte = await compteTracking(userId);
    await releverGroupe(compte.ok ? compte.account.username : null, groupe);
  }
}

async function releverGroupe(
  username: string | null,
  dueWatches: Array<{ id: string; subredditId: string; subreddit: { name: string } }>,
): Promise<void> {
  let browser: Browser | null = null;
  let shouldClose = false;

  try {
    if (username) {
      const existing = findBrowserByUsername(username);
      if (existing) {
        browser = existing.browser;
      } else {
        browser = await launchBrowser(username, { headless: true });
        shouldClose = true;
      }
    } else {
      browser = await launchBrowser('__tracker__', { headless: true });
      shouldClose = true;
    }

    const page = await browser.newPage();

    for (const watch of dueWatches) {
      const subName = watch.subreddit.name;

      const about = await scrapeSubredditAbout(page, subName);
      await new Promise(r => setTimeout(r, 1500));

      const postsData = await scrapeSubredditPosts(page, subName);
      await new Promise(r => setTimeout(r, 1500));

      await prisma.subredditSnapshot.create({
        data: {
          watchId: watch.id,
          subscribers: about?.subscribers ?? 0,
          activeUsers: about?.activeUsers ?? 0,
          postsLast24h: postsData?.postsLast24h ?? 0,
          avgScore: postsData?.avgScore ?? 0,
          avgComments: postsData?.avgComments ?? 0,
          topPostingHours: JSON.stringify(postsData?.topPostingHours ?? []),
        },
      });

      if (about?.subscribers) {
        await prisma.subreddit.update({
          where: { id: watch.subredditId },
          data: { subscribers: about.subscribers, lastChecked: new Date() },
        });
      }
    }

    await page.close();
  } catch {
    // scraping error — will retry next tick
  } finally {
    if (shouldClose) {
      await browser?.close();
    }
  }
}
