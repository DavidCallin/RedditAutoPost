import { prisma } from '@/lib/db';
import { launchBrowser } from './browser';
import { findBrowserByUsername } from './browser-registry';
import type { Browser, Page } from 'puppeteer-core';

interface RedditPostData {
  score: number;
  upvoteRatio: number;
  numComments: number;
}

const CHECK_WINDOWS = [
  { type: '1h', delayMs: 60 * 60 * 1000 },
  { type: '6h', delayMs: 6 * 60 * 60 * 1000 },
  { type: '24h', delayMs: 24 * 60 * 60 * 1000 },
] as const;

async function scrapePostStats(page: Page, publishedUrl: string): Promise<RedditPostData | null> {
  try {
    const jsonUrl = publishedUrl.replace(/\/+$/, '') + '.json';
    await page.goto(jsonUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });

    const bodyText = await page.evaluate(() => document.body?.innerText || '');
    if (!bodyText.trim().startsWith('[') && !bodyText.trim().startsWith('{')) return null;

    const data = JSON.parse(bodyText);
    const listing = Array.isArray(data) ? data[0] : data;
    const post = listing?.data?.children?.[0]?.data;
    if (!post) return null;

    return {
      score: post.score ?? 0,
      upvoteRatio: post.upvote_ratio ?? 0,
      numComments: post.num_comments ?? 0,
    };
  } catch {
    return null;
  }
}

export async function checkPostPerformances(): Promise<void> {
  const now = Date.now();

  const allPubs: { id: string; publishedUrl: string; accountUsername: string; checkType: string }[] = [];

  for (const window of CHECK_WINDOWS) {
    const cutoff = new Date(now - window.delayMs);

    const publications = await prisma.publication.findMany({
      where: {
        status: 'published',
        publishedUrl: { not: '' },
        executedAt: { not: null, lte: cutoff },
        trackers: { none: { checkType: window.type } },
      },
      select: {
        id: true,
        publishedUrl: true,
        account: { select: { username: true } },
      },
      take: 10,
    });

    for (const pub of publications) {
      allPubs.push({
        id: pub.id,
        publishedUrl: pub.publishedUrl,
        accountUsername: pub.account.username,
        checkType: window.type,
      });
    }
  }

  if (allPubs.length === 0) return;

  const byAccount = new Map<string, typeof allPubs>();
  for (const pub of allPubs) {
    const list = byAccount.get(pub.accountUsername) || [];
    list.push(pub);
    byAccount.set(pub.accountUsername, list);
  }

  for (const [username, pubs] of byAccount) {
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

      for (const pub of pubs) {
        const stats = await scrapePostStats(page, pub.publishedUrl);
        if (!stats) continue;

        await prisma.postTracker.create({
          data: {
            publicationId: pub.id,
            score: stats.score,
            upvoteRatio: stats.upvoteRatio,
            numComments: stats.numComments,
            checkType: pub.checkType,
          },
        });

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
