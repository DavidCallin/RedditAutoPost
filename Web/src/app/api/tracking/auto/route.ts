import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername } from '@/lib/automation/browser-registry';
import {
  findTopSubreddits, parseKeywords, trackSubreddit, type NsfwFilter,
} from '@/lib/automation/tracking';

/**
 * Suivi automatique : cherche les subreddits liés aux mots-clés,
 * garde les `count` plus grands et plus actifs, et les ajoute au tracking.
 * Body : { keywords: string, count: number, nsfwFilter?: 'all' | 'nsfw' | 'sfw' }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await req.json();
  const keywords = parseKeywords(typeof body.keywords === 'string' ? body.keywords : '');
  const count = Math.min(Math.max(parseInt(String(body.count ?? 3), 10) || 3, 1), 20);
  const nsfwFilter: NsfwFilter = ['nsfw', 'sfw'].includes(body.nsfwFilter) ? body.nsfwFilter : 'all';

  if (keywords.length === 0) {
    return NextResponse.json({ error: 'Indiquez au moins un mot-clé (2 caractères min)' }, { status: 400 });
  }

  const account = await prisma.redditAccount.findFirst({
    where: { userId: session.user.id, status: 'connected' },
  });
  if (!account) {
    return NextResponse.json({ error: 'Aucun compte Reddit connecté' }, { status: 400 });
  }

  let browser = null;
  let shouldClose = false;
  const existing = findBrowserByUsername(account.username);

  try {
    if (existing) {
      browser = existing.browser;
    } else {
      browser = await launchBrowser(account.username);
      shouldClose = true;
    }

    const page = await browser.newPage();
    await page.goto('https://old.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await new Promise(r => setTimeout(r, 1500));

    const top = await findTopSubreddits(page, keywords, count, nsfwFilter);

    const results = [];
    for (const c of top) {
      try {
        const { status } = await trackSubreddit(page, session.user.id, c.name);
        results.push({ ...c, status });
      } catch (err) {
        results.push({ ...c, status: 'error', error: String(err) });
      }
      await new Promise(r => setTimeout(r, 1000));
    }
    await page.close();

    const added = results.filter(r => r.status === 'created' || r.status === 'reactivated').length;
    await prisma.executionLog.create({
      data: {
        userId: session.user.id,
        level: 'info',
        event: 'tracking:auto',
        message: `Tracking auto « ${keywords.join(', ')} » : ${added} subreddit(s) ajouté(s) sur ${results.length} retenu(s)`,
      },
    });

    return NextResponse.json({ keywords, count, nsfwFilter, results });
  } catch (err) {
    return NextResponse.json({ error: `Erreur: ${String(err)}` }, { status: 500 });
  } finally {
    if (shouldClose && browser) await browser.close();
  }
}
