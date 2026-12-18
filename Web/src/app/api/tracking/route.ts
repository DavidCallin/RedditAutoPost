import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername } from '@/lib/automation/browser-registry';
import { trackSubreddit, trackingSubredditSelect } from '@/lib/automation/tracking';
import { compteTracking } from '@/lib/automation/tracking-account';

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
  const { subredditName, accountId } = body;

  if (!subredditName || typeof subredditName !== 'string') {
    return NextResponse.json({ error: 'subredditName est requis' }, { status: 400 });
  }

  const name = subredditName.replace(/^r\//, '').trim().toLowerCase();
  if (!name) {
    return NextResponse.json({ error: 'Nom de subreddit invalide' }, { status: 400 });
  }

  const compte = await compteTracking(session.user.id, typeof accountId === 'string' ? accountId : null);
  if (!compte.ok) return NextResponse.json({ error: compte.error }, { status: compte.status });
  const account = compte.account;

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
        return NextResponse.json({ error: `r/${name} introuvable, privé ou banni` }, { status: 404 });
      case 'limited':
      case 'blocked':
      case 'error':
        return NextResponse.json({ error: result.error || 'Reddit a refusé la requête' }, { status: result.status === 'limited' ? 429 : 502 });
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
