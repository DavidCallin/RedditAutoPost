import { motsListeNoireActuels } from '@/lib/automation/protection';
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername } from '@/lib/automation/browser-registry';
import {
  findTopSubreddits, parseKeywords, trackSubreddit, type NsfwFilter,
} from '@/lib/automation/tracking';
import { RedditError } from '@/lib/automation/subreddit-rules';
import { compteTracking } from '@/lib/automation/tracking-account';
import { evaluerPromo, type FiltrePromo } from '@/lib/cta';

/**
 * Suivi automatique : cherche les subreddits liés aux mots-clés,
 * garde les `count` plus grands et plus actifs, et les ajoute au tracking.
 * Body : { keywords: string, count: number, nsfwFilter?: 'all' | 'nsfw' | 'sfw', promoFilter?: 'all' | 'cta' | 'body' }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await req.json();
  const keywords = parseKeywords(typeof body.keywords === 'string' ? body.keywords : '');
  const count = Math.min(Math.max(parseInt(String(body.count ?? 3), 10) || 3, 1), 20);
  const nsfwFilter: NsfwFilter = ['nsfw', 'sfw'].includes(body.nsfwFilter) ? body.nsfwFilter : 'all';
  const promoFilter: FiltrePromo = ['cta', 'body'].includes(body.promoFilter) ? body.promoFilter : 'all';

  if (keywords.length === 0) {
    return NextResponse.json({ error: 'Indiquez au moins un mot-clé (2 caractères min)' }, { status: 400 });
  }

  const compte = await compteTracking(session.user.id, typeof body.accountId === 'string' ? body.accountId : null);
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

    let top, rejetes, aRisque;
    try {
      ({ top, rejetes, aRisque } = await findTopSubreddits(page, keywords, count, nsfwFilter, promoFilter, await motsListeNoireActuels()));
    } catch (err) {
      if (!(err instanceof RedditError)) throw err;
      await page.close();
      await prisma.executionLog.create({
        data: {
          userId: session.user.id, level: 'error', event: 'tracking:reddit-error',
          message: `Tracking auto (u/${account.username}) « ${keywords.join(', ')} » interrompu : ${err.message}`,
        },
      });
      return NextResponse.json(
        { ...err.versJson(), error: `Recherche interrompue : ${err.message}` },
        { status: err.code === 'rate_limited' ? 429 : 502 },
      );
    }

    const results: Array<Record<string, unknown>> = [];
    let alerte = '';
    for (const c of top) {
      // Reddit bloque : inutile d'enchaîner les requêtes sur les suivants
      if (alerte) {
        results.push({ ...c, status: 'skipped', error: 'Non traité : Reddit a bloqué les requêtes précédentes' });
        continue;
      }
      try {
        const { status, watch, error } = await trackSubreddit(page, session.user.id, c.name);
        // Évaluation sur les règles complètes qui viennent d'être enregistrées
        const ev = watch ? evaluerPromo(watch.subreddit) : null;
        results.push({ ...c, status, error, promo: ev?.niveau ?? c.promo, promoRaison: ev?.raison ?? c.promoRaison });
        if (status === 'limited' || status === 'blocked') alerte = error || 'Reddit a refusé les requêtes';
      } catch (err) {
        results.push({ ...c, status: 'error', error: String(err) });
      }
      await new Promise(r => setTimeout(r, 1500));
    }
    await page.close();

    const added = results.filter(r => r.status === 'created' || r.status === 'reactivated').length;
    await prisma.executionLog.create({
      data: {
        userId: session.user.id,
        level: alerte ? 'warning' : 'info',
        event: 'tracking:auto',
        message: `Tracking auto (u/${account.username}) « ${keywords.join(', ')} » : ${added} subreddit(s) ajouté(s) sur ${results.length} retenu(s)`
          + (promoFilter !== 'all' ? ` — ${rejetes.length} écarté(s) car leurs règles refusent la promo` : '')
          + (alerte ? ` — arrêté : ${alerte}` : ''),
      },
    });

    return NextResponse.json({
      keywords, count, nsfwFilter, promoFilter, results, alerte, account: account.username,
      activiteIncomplete: top.some(c => c.activiteInconnue),
      rejetes: rejetes.map(r => ({ name: r.name, subscribers: r.subscribers, promo: r.promo, promoRaison: r.promoRaison })),
      aRisque: aRisque.map(r => ({ name: r.name, subscribers: r.subscribers, mot: r.mot })),
    });
  } catch (err) {
    return NextResponse.json({ error: `Erreur: ${String(err)}` }, { status: 500 });
  } finally {
    if (shouldClose && browser) await browser.close();
  }
}
