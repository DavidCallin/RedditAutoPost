import { NextResponse } from 'next/server';
import type { Browser } from 'puppeteer-core';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername, registerBrowser } from '@/lib/automation/browser-registry';
import { verifierSanteCompte } from '@/lib/automation/protection';

/** Bilan de santé du compte : âge, karma, e-mail vérifié, test du shadowban. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  const account = await prisma.redditAccount.findFirst({ where: { id, userId: session.user.id } });
  if (!account) return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });

  let browser: Browser | null = null;
  let fermer = false;
  try {
    // Le profil Chrome ne peut pas être ouvert deux fois : réutiliser celui d'une campagne en cours
    const existant = findBrowserByUsername(account.username);
    if (existant) {
      browser = existant.browser;
    } else {
      // Mode du réglage « headless » (visible sur le VPS) : Reddit bloque plus souvent Chrome invisible
      const headless = (await prisma.setting.findUnique({ where: { key: 'chrome.headless' } }))?.value === 'true';
      browser = await launchBrowser(account.username, { headless });
      registerBrowser(browser, { username: account.username, purpose: 'check', headless });
      fermer = true;
    }
    const page = await browser.newPage();
    try {
      await page.goto('https://www.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 20000 });
      await new Promise(r => setTimeout(r, 1500));
      const bilan = await verifierSanteCompte(page, account.id);
      const maj = await prisma.redditAccount.findUnique({ where: { id: account.id } });
      return NextResponse.json({ ...bilan, account: maj });
    } finally {
      await page.close().catch(() => {});
    }
  } catch (err) {
    return NextResponse.json({ error: `Vérification impossible : ${String(err)}` }, { status: 500 });
  } finally {
    if (fermer) await browser?.close();
  }
}
