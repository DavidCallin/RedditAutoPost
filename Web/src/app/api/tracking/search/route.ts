import { motsListeNoireActuels } from '@/lib/automation/protection';
import { subredditARisque } from '@/lib/garde-fous';
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername } from '@/lib/automation/browser-registry';
import { searchSubreddits, RedditError } from '@/lib/automation/subreddit-rules';
import { compteTracking } from '@/lib/automation/tracking-account';

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q');
  if (!q || q.trim().length < 2) {
    return NextResponse.json({ error: 'Paramètre q requis (min 2 caractères)' }, { status: 400 });
  }

  const compte = await compteTracking(session.user.id, searchParams.get('accountId'));
  if (!compte.ok) return NextResponse.json({ error: compte.error }, { status: compte.status });
  const account = compte.account;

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

    const results = await searchSubreddits(page, q.trim());
    await page.close();

    const tracked = await prisma.subredditWatch.findMany({
      where: { userId: session.user.id, active: true },
      include: { subreddit: { select: { name: true } } },
    });
    const trackedNames = new Set(tracked.map(w => w.subreddit.name.toLowerCase()));

    const motsNoirs = await motsListeNoireActuels();
    const enriched = results.map(r => ({
      ...r,
      alreadyTracked: trackedNames.has(r.name.toLowerCase()),
      // Mot-clé de la liste noire contenu dans le nom (subreddit à risque), ou null
      risque: subredditARisque(r.name, motsNoirs),
    }));

    return NextResponse.json(enriched);
  } catch (err) {
    if (err instanceof RedditError) {
      return NextResponse.json(err.versJson(), { status: err.code === 'rate_limited' ? 429 : 502 });
    }
    return NextResponse.json({ error: `Erreur: ${String(err)}` }, { status: 500 });
  } finally {
    if (shouldClose && browser) await browser.close();
  }
}
