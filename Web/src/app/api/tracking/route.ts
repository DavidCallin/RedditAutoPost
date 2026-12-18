import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername } from '@/lib/automation/browser-registry';
import { trackSubreddit, trackingSubredditSelect } from '@/lib/automation/tracking';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const watches = await prisma.subredditWatch.findMany({
    where: { userId: session.user.id, active: true },
    include: {
      subreddit: { select: trackingSubredditSelect },
      snapshots: { orderBy: { checkedAt: 'desc' }, take: 30 },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(watches);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await req.json();
  const { subredditName } = body;

  if (!subredditName || typeof subredditName !== 'string') {
    return NextResponse.json({ error: 'subredditName est requis' }, { status: 400 });
  }

  const name = subredditName.replace(/^r\//, '').trim().toLowerCase();
  if (!name) {
    return NextResponse.json({ error: 'Nom de subreddit invalide' }, { status: 400 });
  }

  const account = await prisma.redditAccount.findFirst({
    where: { userId: session.user.id, status: 'connected' },
  });

  if (!account) {
    return NextResponse.json({ error: 'Aucun compte Reddit connecté — connectez un compte pour vérifier les subreddits' }, { status: 400 });
  }

  let browser = null;
  let shouldClose = false;
  const existingBrowser = findBrowserByUsername(account.username);

  try {
    if (existingBrowser) {
      browser = existingBrowser.browser;
    } else {
      browser = await launchBrowser(account.username);
      shouldClose = true;
    }

    const page = await browser.newPage();
    await page.goto('https://old.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await new Promise(r => setTimeout(r, 1500));

    const result = await trackSubreddit(page, session.user.id, name);
    await page.close();

    switch (result.status) {
      case 'not_found':
        return NextResponse.json({ error: `r/${name} introuvable ou inaccessible` }, { status: 404 });
      case 'already':
        return NextResponse.json({ error: 'Ce subreddit est déjà suivi' }, { status: 409 });
      case 'reactivated':
        return NextResponse.json(result.watch, { status: 200 });
      default:
        return NextResponse.json(result.watch, { status: 201 });
    }
  } catch (err) {
    return NextResponse.json({ error: `Erreur: ${String(err)}` }, { status: 500 });
  } finally {
    if (shouldClose && browser) await browser.close();
  }
}
