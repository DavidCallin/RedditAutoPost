import { NextResponse } from 'next/server';
import type { Browser } from 'puppeteer-core';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername, registerBrowser } from '@/lib/automation/browser-registry';
import { RedditError } from '@/lib/automation/subreddit-rules';
import { importerCommentaires, JOURS_MAX_IMPORT } from '@/lib/automation/commentaires-compte';
import { estManager } from '@/lib/activite';

/** IP partagée : un import par minute et par compte au plus */
const INTERVALLE_MS = 60_000;
const derniersImports = new Map<string, number>();

/** Relit sur Reddit les commentaires récents du compte et les ajoute à l'historique (lecture seule). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  // Le manager (admin) peut importer pour les comptes de toute l'équipe
  const account = await prisma.redditAccount.findFirst({
    where: estManager(session.user.role) ? { id } : { id, userId: session.user.id },
  });
  if (!account) return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const jours = Math.min(Math.max(Math.round(Number(body.jours) || 3), 1), JOURS_MAX_IMPORT);

  const attente = (derniersImports.get(account.id) ?? 0) + INTERVALLE_MS - Date.now();
  if (attente > 0) {
    return NextResponse.json({ error: `Patientez ${Math.ceil(attente / 1000)} s avant un nouvel import (IP partagée, on ménage Reddit)` }, { status: 429 });
  }
  derniersImports.set(account.id, Date.now());

  let browser: Browser | null = null;
  let fermer = false;
  try {
    // Le profil Chrome ne peut pas être ouvert deux fois : réutiliser celui d'une campagne en cours
    const existant = findBrowserByUsername(account.username);
    if (existant) {
      browser = existant.browser;
    } else {
      const headless = (await prisma.setting.findUnique({ where: { key: 'chrome.headless' } }))?.value === 'true';
      browser = await launchBrowser(account.username, { headless });
      registerBrowser(browser, { username: account.username, purpose: 'check', headless });
      fermer = true;
    }
    const page = await browser.newPage();
    try {
      await page.goto('https://old.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 20000 });
      await new Promise(r => setTimeout(r, 1500));
      const bilan = await importerCommentaires(page, account, jours);
      await prisma.executionLog.create({
        data: {
          userId: session.user.id,
          level: 'info',
          event: 'comments:import',
          message: `Commentaires de u/${account.username} relus sur ${jours} j : ${bilan.lus} trouvé(s), ${bilan.nouveaux} nouveau(x)`,
        },
      });
      return NextResponse.json({ ...bilan, jours, account: account.username });
    } finally {
      await page.close().catch(() => {});
    }
  } catch (err) {
    if (err instanceof RedditError) {
      return NextResponse.json(err.versJson(), { status: err.code === 'rate_limited' ? 429 : 502 });
    }
    return NextResponse.json({ error: `Import impossible : ${String(err)}` }, { status: 500 });
  } finally {
    if (fermer) await browser?.close().catch(() => {});
  }
}
