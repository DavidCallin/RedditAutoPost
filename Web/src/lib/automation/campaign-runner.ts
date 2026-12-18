import { type Browser, type Page } from 'puppeteer-core';
import { launchBrowser } from './browser';
import { registerBrowser } from './browser-registry';
import { prisma } from '@/lib/db';
import { formatDuration } from '@/lib/duration';
import { posterCommentaire } from './commenter';
import { deciderPlacementCta, resoudreCta, retirerEmojis, ajouterCtaAuCorps, type CtaPlacement, type SubPourCta } from '@/lib/cta';
import path from 'path';
import fs from 'fs';

const SCREENSHOTS_DIR = path.join(process.cwd(), 'public', 'screenshots');

type CampaignStatus = 'running' | 'completed' | 'completed_with_errors' | 'failed';

interface CampaignState {
  cancel: boolean;
  /** Pause entre deux publications : heure de la prochaine (timestamp ms) */
  nextAt?: number;
  nextSubreddit?: string;
  /** Attente de validation manuelle d'un CAPTCHA */
  captcha?: { subreddit: string; since: number; deadline: number };
}

const activeCampaigns = new Map<string, CampaignState>();

export function isCampaignRunning(campaignId: string): boolean {
  return activeCampaigns.has(campaignId);
}

export function cancelCampaign(campaignId: string): void {
  const state = activeCampaigns.get(campaignId);
  if (state) state.cancel = true;
}

export async function getCampaignProgress(campaignId: string) {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { status: true, name: true },
  });
  const total = await prisma.publication.count({ where: { campaignId } });
  const succeeded = await prisma.publication.count({ where: { campaignId, status: 'published' } });
  const failed = await prisma.publication.count({ where: { campaignId, status: 'failed' } });
  const completed = succeeded + failed;
  const running = isCampaignRunning(campaignId);

  const currentLog = await prisma.executionLog.findFirst({
    where: { campaignId, event: 'publication:start' },
    orderBy: { createdAt: 'desc' },
  });
  const current = currentLog?.message?.match(/r\/(\S+)/)?.[1] || null;

  const state = activeCampaigns.get(campaignId);
  const waiting = state?.nextAt && state.nextAt > Date.now()
    ? { until: state.nextAt, subreddit: state.nextSubreddit ?? null }
    : null;

  return {
    status: campaign?.status || 'unknown', name: campaign?.name, total, completed, succeeded, failed, current, running,
    waiting,
    captcha: state?.captcha ?? null,
  };
}

async function delay(min: number, max: number): Promise<void> {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function getSettingMs(key: string, fallback: number): Promise<number> {
  const v = parseInt((await prisma.setting.findUnique({ where: { key } }))?.value || '', 10);
  return Number.isFinite(v) && v >= 0 ? v : fallback;
}

/** Délais min/max entre publications (paramètres, en ms), remis dans l'ordre si besoin */
async function lireDelais(): Promise<{ min: number; max: number }> {
  const min = await getSettingMs('automation.delayMin', 2000);
  const max = await getSettingMs('automation.delayMax', 5000);
  return min <= max ? { min, max } : { min: max, max: min };
}

/** Attente interrompue dès que la campagne est annulée */
async function attenteAnnulable(ms: number, state: CampaignState): Promise<void> {
  const fin = Date.now() + ms;
  while (!state.cancel && Date.now() < fin) {
    await new Promise(r => setTimeout(r, Math.min(1000, fin - Date.now())));
  }
}

const ANTI_BOT_TEXTES = ['pas un robot', 'not a robot', 'activité automatisée', 'automated activity'];
const MSG_ANTI_BOT = '⚠ Reddit a détecté une activité automatisée (anti-bot). Intervention manuelle requise : ouvrir Reddit dans un navigateur et confirmer le CAPTCHA, ou enregistrer le compte sur reddit.com/prefs/apps';

async function detecterAntiBot(page: Page): Promise<boolean> {
  const texte = await page.evaluate(() => document.body?.innerText || '');
  return ANTI_BOT_TEXTES.some(t => texte.includes(t));
}

interface ValidationManuelleCtx {
  campaignId: string;
  userId: string;
  publicationId: string;
  subreddit: string;
  state: CampaignState;
  headless: boolean;
  timeoutMs: number;
}

/**
 * Met la campagne en pause jusqu'à ce que l'utilisateur valide le CAPTCHA dans Chrome.
 * Retourne true si le message anti-bot a disparu avant le délai, false sinon (délai, annulation, Chrome invisible).
 */
async function attendreValidationManuelle(page: Page, ctx: ValidationManuelleCtx): Promise<boolean> {
  const log = (level: string, event: string, message: string) => prisma.executionLog.create({
    data: { campaignId: ctx.campaignId, userId: ctx.userId, publicationId: ctx.publicationId, level, event, message },
  });

  if (ctx.headless) {
    await log('error', 'captcha:headless', `CAPTCHA sur r/${ctx.subreddit}, mais Chrome tourne en mode invisible : impossible de le valider à la main. Mettez « Mode headless » à false dans les paramètres.`);
    return false;
  }

  const deadline = Date.now() + ctx.timeoutMs;
  ctx.state.captcha = { subreddit: ctx.subreddit, since: Date.now(), deadline };
  await log('warning', 'captcha:waiting', `Action requise : Reddit demande de confirmer que vous n'êtes pas un robot (r/${ctx.subreddit}). Validez-le dans la fenêtre Chrome. La campagne attend jusqu'à ${new Date(deadline).toLocaleTimeString('fr-FR')}.`);
  try { await page.bringToFront(); } catch {}

  // Résolu quand le message a disparu sur deux vérifications de suite
  let absences = 0;
  while (absences < 2 && !ctx.state.cancel && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 3000));
    try {
      absences = (await detecterAntiBot(page)) ? 0 : absences + 1;
    } catch {
      // page en cours de navigation : on revérifie au tour suivant
    }
  }
  ctx.state.captcha = undefined;

  if (absences >= 2) {
    await log('info', 'captcha:resolved', `CAPTCHA validé sur r/${ctx.subreddit} : reprise de la publication.`);
    return true;
  }
  await log('error', 'captcha:timeout', ctx.state.cancel
    ? `Campagne annulée pendant l'attente du CAPTCHA (r/${ctx.subreddit}).`
    : `CAPTCHA non validé à temps sur r/${ctx.subreddit} : publication abandonnée.`);
  return false;
}

const SEL_TITRE = 'pierce/textarea[name="title"]';
const SEL_CORPS = 'pierce/div[contenteditable="true"]';
const SEL_LIEN = [
  'pierce/textarea[name="link"]',
  'pierce/input[name="link"]',
  'pierce/textarea[placeholder*="Link" i]',
  'pierce/input[placeholder*="Link" i]',
  'pierce/textarea[placeholder*="Lien" i]',
  'pierce/input[placeholder*="Lien" i]',
  'pierce/input[type="url"]',
];

async function premierVisible(page: Page, selecteurs: string | string[], timeout = 20000) {
  const liste = Array.isArray(selecteurs) ? selecteurs : [selecteurs];
  const debut = Date.now();
  while (Date.now() - debut < timeout) {
    for (const selecteur of liste) {
      for (const el of await page.$$(selecteur)) {
        const box = await el.boundingBox();
        if (box && box.width > 0 && box.height > 0) return el;
      }
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`Aucun élément visible pour : ${liste.join(' | ')}`);
}

async function fermerOverlays(page: Page): Promise<void> {
  try {
    // Escape ferme la plupart des modals/overlays
    await page.keyboard.press('Escape');
    await new Promise(r => setTimeout(r, 500));
    await page.keyboard.press('Escape');
    await new Promise(r => setTimeout(r, 500));
  } catch {}
}

async function lireValeurChamp(champ: Awaited<ReturnType<typeof premierVisible>>): Promise<string> {
  return champ.evaluate(el => {
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return el.value;
    return (el as HTMLElement).textContent || '';
  });
}

async function saisir(page: Page, selecteurs: string | string[], texte: string, delai: number, timeout: number) {
  await fermerOverlays(page);
  const champ = await premierVisible(page, selecteurs, timeout);

  for (let tentative = 0; tentative < 3; tentative++) {
    await champ.evaluate(el => {
      (el as HTMLElement).scrollIntoView({ block: 'center' });
      (el as HTMLElement).focus();
      (el as HTMLElement).click();
    });
    await new Promise(r => setTimeout(r, 500));

    // Vider le champ
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await new Promise(r => setTimeout(r, 200));

    // Taper le texte
    await page.keyboard.type(texte, { delay: delai });
    await new Promise(r => setTimeout(r, 300));

    // Vérifier que le texte est correct
    const valeur = await lireValeurChamp(champ);
    if (valeur.trim() === texte.trim()) return;

    // Texte incorrect — fallback injection JS à la dernière tentative
    if (tentative === 2) {
      await champ.evaluate((el, val) => {
        if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
          const proto = el instanceof HTMLTextAreaElement
            ? window.HTMLTextAreaElement.prototype
            : window.HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) setter.call(el, val); else el.value = val;
        } else {
          (el as HTMLElement).textContent = val;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, texte);
      await new Promise(r => setTimeout(r, 300));
    }
  }
}

async function trouverBoutonPublier(page: Page, timeout = 20000) {
  const debut = Date.now();
  while (Date.now() - debut < timeout) {
    for (const b of await page.$$('pierce/button')) {
      const box = await b.boundingBox();
      if (!box || box.width === 0 || box.height === 0) continue;
      const texte = (await b.evaluate(el => (el as HTMLElement).innerText || el.textContent || '')).trim().toLowerCase();
      if (!/^(publier|post|poster)$/.test(texte)) continue;
      const dansModal = await b.evaluate(el => {
        let parent = el.parentElement;
        while (parent) {
          const role = parent.getAttribute('role');
          const cls = parent.className || '';
          if (role === 'dialog' || role === 'alertdialog' || cls.includes('modal') || cls.includes('Modal') || cls.includes('overlay') || cls.includes('Overlay') || cls.includes('draft') || cls.includes('Draft')) {
            return true;
          }
          parent = parent.parentElement;
        }
        return false;
      });
      if (dansModal) continue;
      return b;
    }
    await new Promise(r => setTimeout(r, 500));
  }
  return null;
}

async function dismissPopups(page: Page): Promise<void> {
  // Cookie consent
  try {
    const cookieBtn = await page.evaluate(() => {
      for (const btn of document.querySelectorAll('button')) {
        const txt = (btn as HTMLElement).innerText?.toLowerCase() || '';
        if (txt.includes('tout accepter') || txt.includes('accept all') || txt.includes('accept')) {
          (btn as HTMLElement).click();
          return true;
        }
      }
      return false;
    });
    if (cookieBtn) await new Promise(r => setTimeout(r, 1000));
  } catch {}

  // NSFW age verification
  try {
    const nsfwBtn = await page.evaluate(() => {
      for (const btn of document.querySelectorAll('button')) {
        const txt = (btn as HTMLElement).innerText?.toLowerCase() || '';
        if (txt.includes('yes') || txt.includes('oui') || txt.includes('continuer') || txt.includes('continue') || txt.includes('i am over') || txt.includes("j'ai plus")) {
          (btn as HTMLElement).click();
          return true;
        }
      }
      // Also try clicking any "over 18" link/button
      for (const el of document.querySelectorAll('a, button, [role="button"]')) {
        const txt = (el as HTMLElement).innerText?.toLowerCase() || '';
        if (txt.includes('over 18') || txt.includes('18+') || txt.includes('plus de 18')) {
          (el as HTMLElement).click();
          return true;
        }
      }
      return false;
    });
    if (nsfwBtn) await new Promise(r => setTimeout(r, 1500));
  } catch {}

  // Brouillons / Drafts modal + tout overlay restant
  try {
    await page.keyboard.press('Escape');
    await new Promise(r => setTimeout(r, 800));
    await page.keyboard.press('Escape');
    await new Promise(r => setTimeout(r, 500));
  } catch {}

  // Shadow DOM popups (Reddit new UI)
  try {
    await page.evaluate(() => {
      const roots = document.querySelectorAll('*');
      for (const el of roots) {
        if (el.shadowRoot) {
          for (const btn of el.shadowRoot.querySelectorAll('button')) {
            const txt = (btn as HTMLElement).innerText?.toLowerCase() || '';
            if (txt.includes('tout accepter') || txt.includes('accept all') || txt.includes('accept')) {
              (btn as HTMLElement).click();
            }
            if (txt.includes('yes') || txt.includes('oui') || txt.includes('continuer') || txt.includes('continue')) {
              (btn as HTMLElement).click();
            }
          }
        }
      }
    });
    await new Promise(r => setTimeout(r, 500));
  } catch {}
}

async function trySelectFlair(page: Page): Promise<boolean> {
  try {
    // Étape 1 : chercher le vrai bouton flair (pas "étiquettes" qui ouvre NSFW/Spoiler)
    // Reddit nouvelle UI : le bouton flair contient souvent "Flair" ou montre un picker
    // On utilise pierce/ pour traverser le shadow DOM
    const flairBtnFound = await page.evaluate(() => {
      // Chercher un bouton qui ouvre spécifiquement le flair picker
      // Sur la nouvelle UI Reddit, le flair est souvent un dropdown/bouton séparé
      const allBtns = Array.from(document.querySelectorAll('button, [role="button"]'));
      for (const btn of allBtns) {
        const txt = (btn as HTMLElement).innerText?.trim().toLowerCase() || '';
        const ariaLabel = btn.getAttribute('aria-label')?.toLowerCase() || '';
        // Éviter le bouton "Ajouter des étiquettes" qui ouvre NSFW/Spoiler
        if (txt.includes('étiquette') || txt.includes('tag')) continue;
        if (txt.includes('flair') || ariaLabel.includes('flair')) {
          (btn as HTMLElement).click();
          return 'flair-btn';
        }
      }
      return null;
    });

    if (flairBtnFound) {
      await new Promise(r => setTimeout(r, 1500));
    }

    // Étape 2 : essayer via pierce selector (shadow DOM Reddit)
    if (!flairBtnFound) {
      try {
        const flairBtn = await page.$('pierce/[aria-label*="flair" i], pierce/flair-picker, pierce/button[class*="flair" i]');
        if (flairBtn) {
          await flairBtn.click();
          await new Promise(r => setTimeout(r, 1500));
        }
      } catch {}
    }

    // Étape 3 : sélectionner le premier flair dans la modale/dropdown
    const selected = await page.evaluate(() => {
      // Chercher radio buttons, options, ou items de flair
      const selectors = [
        'input[type="radio"][name*="flair"]',
        '[data-testid="flair_picker"] [role="option"]',
        '[role="radiogroup"] [role="radio"]',
        '[role="listbox"] [role="option"]',
        '[class*="FlairPicker"] [role="option"]',
        '[class*="flair-picker"] li',
        '[class*="flair-list"] button',
      ];

      for (const sel of selectors) {
        const items = document.querySelectorAll(sel);
        if (items.length > 0) {
          (items[0] as HTMLElement).click();
          return sel;
        }
      }

      // Chercher dans le shadow DOM
      for (const root of document.querySelectorAll('*')) {
        if (root.shadowRoot) {
          for (const el of root.shadowRoot.querySelectorAll(
            '[role="option"], [role="radio"], input[type="radio"], flair-list-item'
          )) {
            if ((el as HTMLElement).offsetHeight > 0) {
              (el as HTMLElement).click();
              return 'shadow-flair';
            }
          }
        }
      }

      return null;
    });

    if (selected) {
      await new Promise(r => setTimeout(r, 1000));

      // Confirmer : "Appliquer" / "Apply" / "Save"
      await page.evaluate(() => {
        for (const btn of document.querySelectorAll('button')) {
          const txt = (btn as HTMLElement).innerText?.trim().toLowerCase() || '';
          if (txt === 'appliquer' || txt === 'apply' || txt === 'save' || txt === 'sauvegarder' || txt === 'done') {
            (btn as HTMLElement).click();
            return;
          }
        }
      });
      await new Promise(r => setTimeout(r, 1000));
      return true;
    }

    // Étape 4 : si pas de flair picker trouvé, fermer le modal étiquettes s'il est ouvert
    await page.evaluate(() => {
      // Fermer modal étiquettes si ouvert (cliquer Annuler ou X)
      for (const btn of document.querySelectorAll('button')) {
        const txt = (btn as HTMLElement).innerText?.trim().toLowerCase() || '';
        if (txt === 'annuler' || txt === 'cancel') {
          (btn as HTMLElement).click();
          return;
        }
      }
      // Cliquer le X de fermeture
      for (const btn of document.querySelectorAll('button[aria-label="close"], button[aria-label="fermer"]')) {
        (btn as HTMLElement).click();
        return;
      }
    });
    await new Promise(r => setTimeout(r, 500));

    return false;
  } catch {
    return false;
  }
}

/**
 * Active le tag NSFW dans le formulaire de soumission Reddit.
 * Ouvre le panneau « Ajouter des étiquettes / Add tags », active l'interrupteur NSFW
 * puis valide le panneau. Retourne true si l'interrupteur NSFW est activé.
 * Pas de fonctions nommées dans page.evaluate : le code est sérialisé tel quel.
 */
async function marquerNsfw(page: Page): Promise<boolean> {
  // Étape 1 : ouvrir le panneau des étiquettes (NSFW / Spoiler)
  await page.evaluate(() => {
    const all: Element[] = [];
    const stack: Array<Document | ShadowRoot> = [document];
    while (stack.length) {
      const root = stack.pop()!;
      for (const el of root.querySelectorAll('*')) {
        all.push(el);
        if (el.shadowRoot) stack.push(el.shadowRoot);
      }
    }
    for (const el of all) {
      if (!(el instanceof HTMLElement)) continue;
      if (el.tagName !== 'BUTTON' && el.getAttribute('role') !== 'button') continue;
      if (el.offsetWidth === 0 || el.offsetHeight === 0) continue;
      const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
      const aria = (el.getAttribute('aria-label') || '').toLowerCase();
      if (txt.includes('flair') || aria.includes('flair')) continue;
      if (/étiquette|\btags?\b/.test(txt) || /étiquette|\btags?\b/.test(aria)) {
        el.click();
        return true;
      }
    }
    return false;
  });
  await new Promise(r => setTimeout(r, 1500));

  // Étape 2 : trouver l'interrupteur NSFW (pas celui de Spoiler) et l'activer
  const etatNsfw = async (cliquer: boolean) => page.evaluate((doClick) => {
    const all: Element[] = [];
    const stack: Array<Document | ShadowRoot> = [document];
    while (stack.length) {
      const root = stack.pop()!;
      for (const el of root.querySelectorAll('*')) {
        all.push(el);
        if (el.shadowRoot) stack.push(el.shadowRoot);
      }
    }
    const toggles = all.filter(el =>
      el.matches('input[type="checkbox"], [role="switch"], [role="checkbox"], faceplate-switch-input'));

    for (const el of toggles) {
      const attrs = `${el.getAttribute('name') || ''} ${el.id || ''} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
      let estNsfw = attrs.includes('nsfw');

      // Sinon : remonter jusqu'au premier parent qui mentionne NSFW, sans englober Spoiler
      if (!estNsfw) {
        let node: Element | null = el;
        for (let i = 0; i < 6 && node; i++) {
          const txt = ((node as HTMLElement).innerText || node.textContent || '').toLowerCase();
          if (txt.includes('nsfw') || txt.includes('18+')) {
            estNsfw = !txt.includes('spoiler') && !txt.includes('divulg');
            break;
          }
          const parent: Element | null = node.parentElement;
          node = parent ?? ((node.getRootNode() as ShadowRoot).host || null);
        }
      }
      if (!estNsfw) continue;

      const estCoche =
        (el as HTMLInputElement).checked === true ||
        el.getAttribute('aria-checked') === 'true' ||
        el.hasAttribute('checked');

      // L'état après le clic est relu par un second appel (sans clic)
      if (!estCoche && doClick) (el as HTMLElement).click();
      return { trouve: true, coche: estCoche };
    }
    return { trouve: false, coche: false };
  }, cliquer);

  let etat = await etatNsfw(true);
  if (etat.trouve && !etat.coche) {
    await new Promise(r => setTimeout(r, 800));
    etat = await etatNsfw(false);
  }
  if (!etat.trouve) return false;

  // Étape 3 : valider le panneau des étiquettes (jamais le bouton Publier)
  await page.evaluate(() => {
    const all: Element[] = [];
    const stack: Array<Document | ShadowRoot> = [document];
    while (stack.length) {
      const root = stack.pop()!;
      for (const el of root.querySelectorAll('*')) {
        all.push(el);
        if (el.shadowRoot) stack.push(el.shadowRoot);
      }
    }
    const libelles = ['ajouter', 'add', 'appliquer', 'apply', 'enregistrer', 'save', 'done', 'terminé', 'confirmer', 'confirm'];
    for (const el of all) {
      if (!(el instanceof HTMLElement) || el.tagName !== 'BUTTON') continue;
      if (el.offsetWidth === 0 || el.offsetHeight === 0) continue;
      const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
      if (libelles.includes(txt)) {
        el.click();
        return;
      }
    }
  });
  await new Promise(r => setTimeout(r, 1000));

  return etat.coche;
}

/**
 * Navigation robuste : accepte la fenêtre « Quitter la page ? » d'un formulaire déjà rempli
 * (sinon Chrome annule la navigation : net::ERR_ABORTED) et réessaie une fois.
 */
async function allerA(page: Page, url: string): Promise<void> {
  if (!(page as any).__dialogAuto) {
    page.on('dialog', d => { d.accept().catch(() => {}); });
    (page as any).__dialogAuto = true;
  }
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  } catch (err) {
    if (!String(err).includes('ERR_ABORTED')) throw err;
    await new Promise(r => setTimeout(r, 1500));
    await page.goto('about:blank').catch(() => {});
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  }
}

/** Clique le premier bouton visible dont le texte correspond (shadow DOM compris). */
async function cliquerBoutonTexte(page: Page, textes: string[]): Promise<boolean> {
  return page.evaluate((cibles) => {
    const all: Element[] = [];
    const stack: Array<Document | ShadowRoot> = [document];
    while (stack.length) {
      const root = stack.pop()!;
      for (const el of root.querySelectorAll('*')) {
        all.push(el);
        if (el.shadowRoot) stack.push(el.shadowRoot);
      }
    }
    for (const el of all) {
      if (!(el instanceof HTMLElement)) continue;
      if (el.tagName !== 'BUTTON' && el.getAttribute('role') !== 'button') continue;
      if (el.offsetWidth === 0 || el.offsetHeight === 0) continue;
      const txt = (el.innerText || el.textContent || '').trim().toLowerCase();
      const aria = (el.getAttribute('aria-label') || '').trim().toLowerCase();
      if (cibles.some(c => txt === c || aria === c)) {
        el.click();
        return true;
      }
    }
    return false;
  }, textes.map(t => t.toLowerCase()));
}

/** Remplit le corps du post s'il existe sur la page (facultatif pour les posts image / lien). */
async function saisirCorpsSiPresent(page: Page, content: string): Promise<boolean> {
  if (!content.trim()) return false;
  try {
    await premierVisible(page, SEL_CORPS, 4000);
  } catch {
    return false;
  }
  await saisir(page, SEL_CORPS, content, 10, 10000);
  return true;
}

export interface PostOptions {
  /** Marquer le post NSFW (18+) */
  nsfw?: boolean;
  /** Le subreddit est entièrement NSFW : Reddit marque déjà les posts */
  subIsNsfw?: boolean;
  /**
   * Appelé quand Reddit affiche un CAPTCHA / message anti-bot.
   * Doit attendre la validation manuelle et retourner true si elle a eu lieu.
   * Sans ce rappel, la publication échoue immédiatement.
   */
  onAntiBot?: () => Promise<boolean>;
}

export async function postToSubreddit(
  page: Page,
  subredditName: string,
  title: string,
  content: string,
  url: string,
  type: string,
  imagePath?: string,
  options: PostOptions = {}
): Promise<{ success: boolean; publishedUrl: string; error: string; screenshotPath: string; bodyTyped: boolean }> {
  // Le corps (et donc un éventuel CTA qu'il contient) a-t-il réellement été saisi ?
  let bodyTyped = false;
  try {
    const isImage = type === 'image' && imagePath;
    const submitType = isImage ? 'IMAGE' : (type === 'link' && url ? 'LINK' : 'TEXT');
    const submitUrl = `https://www.reddit.com/r/${subredditName}/submit?type=${submitType}`;
    await allerA(page, submitUrl);
    await delay(2000, 4000);

    await dismissPopups(page);
    await delay(500, 1000);

    // Détection anti-bot avant de remplir le formulaire : pause pour validation manuelle,
    // puis rechargement de la page de soumission (rien n'a encore été envoyé)
    if (await detecterAntiBot(page)) {
      if (!options.onAntiBot || !(await options.onAntiBot())) throw new Error(MSG_ANTI_BOT);
      await allerA(page, submitUrl);
      await delay(2000, 4000);
      await dismissPopups(page);
      if (await detecterAntiBot(page)) throw new Error(MSG_ANTI_BOT);
    }

    await saisir(page, SEL_TITRE, title, 20, 30000);
    await delay(500, 1000);

    if (isImage && imagePath) {
      // Nouveau formulaire Reddit : le champ fichier peut n'exister qu'après « Ajouter une image »
      const fileInput = await page.$('pierce/input[type="file"]');
      if (fileInput) {
        await (fileInput as any).uploadFile(imagePath);
      } else {
        const [chooser] = await Promise.all([
          page.waitForFileChooser({ timeout: 10000 }),
          cliquerBoutonTexte(page, ['ajouter une image', 'add image', 'ajouter des images', 'add images', 'images & video', 'images et vidéos', 'upload']),
        ]).catch(() => [null] as const);
        if (!chooser) throw new Error('Champ upload image introuvable sur la page de soumission Reddit');
        await chooser.accept([imagePath]);
      }
      await delay(4000, 6000);
      // Texte sous l'image (CTA) si le subreddit le permet
      bodyTyped = await saisirCorpsSiPresent(page, content);
    } else if (submitType === 'LINK' && url) {
      // Nouveau formulaire Reddit : le champ lien n'apparaît qu'après « Ajouter un lien »
      try {
        await premierVisible(page, SEL_LIEN, 3000);
      } catch {
        await cliquerBoutonTexte(page, ['ajouter un lien', 'add link', 'add a link']);
        await delay(1000, 1500);
      }
      await saisir(page, SEL_LIEN, url, 10, 20000);
      bodyTyped = await saisirCorpsSiPresent(page, content);
    } else if (content) {
      await saisir(page, SEL_CORPS, content, 10, 20000);
      bodyTyped = true;
    }

    await delay(1000, 2000);

    if (options.nsfw) {
      const nsfwOk = await marquerNsfw(page);
      if (!nsfwOk && !options.subIsNsfw) {
        throw new Error('Impossible d\'activer le tag NSFW dans le formulaire Reddit : publication annulée pour ne pas publier sans le tag 18+');
      }
      await delay(500, 1000);
    }

    const bouton = await trouverBoutonPublier(page);
    if (!bouton) throw new Error('Bouton Publier introuvable');

    // Attendre que le bouton soit activé, sinon tenter de sélectionner un flair
    let flairAttempted = false;
    const debut = Date.now();
    while (await bouton.evaluate(b => (b as HTMLButtonElement).disabled || b.getAttribute('aria-disabled') === 'true')) {
      if (Date.now() - debut > 15000) {
        throw new Error('Bouton Publier désactivé (flair, règle ou champ manquant ?)');
      }

      if (!flairAttempted && Date.now() - debut > 2000) {
        flairAttempted = true;
        await trySelectFlair(page);
        await new Promise(r => setTimeout(r, 2000));
      }

      await new Promise(r => setTimeout(r, 500));
    }

    await new Promise(r => setTimeout(r, 1000));
    await bouton.evaluate(b => (b as HTMLElement).scrollIntoView({ block: 'center' }));
    await bouton.evaluate(b => (b as HTMLElement).click());

    {
      let debutNav = Date.now();
      let navOk = false;
      let reclicApresCaptcha = false;
      while (Date.now() - debutNav < 30000) {
        // Vérifier si on a navigué vers le post
        const currentPath = await page.evaluate(() => location.pathname);
        if (currentPath.includes('/comments/') || (!currentPath.includes('/submit') && currentPath.includes(`/r/${subredditName}`))) {
          navOk = true;
          break;
        }

        const pageText = await page.evaluate(() => document.body.innerText || '');

        // Détection anti-bot / CAPTCHA après le clic : pause pour validation manuelle
        if (ANTI_BOT_TEXTES.some(t => pageText.includes(t))) {
          if (!options.onAntiBot || !(await options.onAntiBot())) throw new Error(MSG_ANTI_BOT);
          // Validé : Reddit envoie souvent le post tout seul. Sinon on reclique une fois sur Publier.
          debutNav = Date.now();
          reclicApresCaptcha = true;
          continue;
        }

        if (reclicApresCaptcha && Date.now() - debutNav > 10000) {
          reclicApresCaptcha = false;
          if ((await page.evaluate(() => location.pathname)).includes('/submit')) {
            const boutonBis = await trouverBoutonPublier(page, 3000);
            const actif = boutonBis && !(await boutonBis.evaluate(b => (b as HTMLButtonElement).disabled || b.getAttribute('aria-disabled') === 'true'));
            if (boutonBis && actif) await boutonBis.evaluate(b => (b as HTMLElement).click());
          }
        }

        // Cliquer sur "Oui, j'ai plus de 18 ans" si modal "Contenu sensible"
        if (pageText.includes('Contenu sensible') || pageText.includes('Sensitive content') || pageText.includes('plus de 18') || pageText.includes('over 18')) {
          await page.evaluate(() => {
            for (const btn of document.querySelectorAll('button')) {
              const txt = (btn as HTMLElement).innerText?.trim() || '';
              if (txt.includes('plus de 18') || txt.includes('over 18') || txt.includes('I am over')) {
                (btn as HTMLElement).click();
                return;
              }
            }
          });
          await new Promise(r => setTimeout(r, 1500));
        }

        await new Promise(r => setTimeout(r, 500));
      }

      if (!navOk) {
        const pageError = await page.evaluate(() => {
          const el = document.querySelector('[class*="error"], [class*="Error"]');
          return el?.textContent?.trim() || null;
        });
        const bodyText = await page.evaluate(() => document.body.innerText || '');
        if (bodyText.includes('limite de taux') || bodyText.includes('rate limit')) {
          throw new Error('Rate limit Reddit — trop de publications trop rapides, réessayez plus tard');
        }
        throw new Error(pageError || 'Page du post non atteinte après le clic (message d\'erreur, flair ou vérification affichés ?)');
      }
    }

    await new Promise(r => setTimeout(r, 2000));

    let publishedUrl = page.url();
    if (!publishedUrl.includes('/comments/')) {
      const postUrl = await page.evaluate(() => {
        const link = document.querySelector('a[href*="/comments/"]') as HTMLAnchorElement | null;
        return link?.href || null;
      });
      if (postUrl) publishedUrl = postUrl;
    }

    return {
      success: true,
      publishedUrl,
      error: '',
      screenshotPath: '',
      bodyTyped,
    };
  } catch (err) {
    let screenshotPath = '';
    try {
      fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
      const filename = `error-${subredditName}-${Date.now()}.png`;
      const filepath = path.join(SCREENSHOTS_DIR, filename);
      await page.screenshot({ path: filepath, fullPage: true });
      screenshotPath = `/api/screenshots/${filename}`;
    } catch {}
    return { success: false, publishedUrl: '', error: String(err), screenshotPath, bodyTyped };
  }
}

function adaptTitle(baseTitle: string, subreddit: any): string {
  let title = baseTitle;
  try {
    const required: string[] = JSON.parse(subreddit.titleRequired || '[]')
      .filter((s: string) => s && s.trim().length > 0);
    if (required.length > 0) {
      const titleLower = title.toLowerCase();
      const alreadyHasOne = required.some(r => titleLower.includes(r.toLowerCase()));
      if (!alreadyHasOne) {
        const preferred = required.find(r => r.toLowerCase() === 'request') || required[required.length - 1];
        title = `[${preferred}] ${title}`;
      }
    }
    const blacklist: string[] = JSON.parse(subreddit.titleBlacklist || '[]');
    for (const word of blacklist) {
      if (!word || !word.trim()) continue;
      title = title.replace(new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '');
    }
  } catch {}
  return title.trim().slice(0, 300);
}

export interface CtaResultat {
  /** Emplacement effectif (body devient comment si le formulaire n'avait pas de champ texte) */
  placement: CtaPlacement;
  raison: string;
  /** Les règles semblent interdire la promo même en commentaire */
  risque: boolean;
  /** CTA effectivement publié */
  ok: boolean;
  error: string;
  texte: string;
}

type ResultatPost = Awaited<ReturnType<typeof postToSubreddit>>;

/**
 * Publie le post puis place le CTA : dans le corps ou en premier commentaire selon
 * les règles du subreddit (voir deciderPlacementCta). Si le CTA devait aller dans le
 * corps mais que le formulaire n'avait pas de champ texte, il est posté en commentaire.
 */
export async function publierAvecCta(
  page: Page,
  args: {
    subreddit: SubPourCta & { name: string };
    title: string;
    content: string;
    url: string;
    type: string;
    imagePath?: string;
    options?: PostOptions;
    cta: string;
    ctaMode: string;
  },
): Promise<{ result: ResultatPost; cta: CtaResultat | null }> {
  const { subreddit, title, content, url, type, imagePath, options } = args;
  if (!args.cta.trim()) {
    return { result: await postToSubreddit(page, subreddit.name, title, content, url, type, imagePath, options), cta: null };
  }

  const decision = deciderPlacementCta(subreddit, args.ctaMode, args.cta);
  const texte = decision.sansEmojis ? retirerEmojis(args.cta) : args.cta.trim();
  const cta: CtaResultat = { placement: decision.placement, raison: decision.raison, risque: decision.risque, ok: false, error: '', texte };

  const contenu = decision.placement === 'body' ? ajouterCtaAuCorps(content, texte) : content;
  const result = await postToSubreddit(page, subreddit.name, title, contenu, url, type, imagePath, options);
  if (!result.success || decision.placement === 'none') return { result, cta };

  if (decision.placement === 'body') {
    if (result.bodyTyped) {
      cta.ok = true;
      return { result, cta };
    }
    cta.placement = 'comment';
    cta.raison += ' — pas de champ texte dans le formulaire, CTA mis en commentaire';
  }

  if (!result.publishedUrl.includes('/comments/')) {
    cta.error = 'URL du post inconnue : impossible de commenter';
    return { result, cta };
  }
  await delay(3000, 6000);
  const com = await posterCommentaire(page, result.publishedUrl, texte);
  cta.ok = com.ok;
  cta.error = com.error;
  return { result, cta };
}

/** Ligne de log décrivant ce qui a été fait du CTA. */
export function messageCta(sub: string, cta: CtaResultat): { level: 'info' | 'warning'; event: string; message: string } {
  const risque = cta.risque ? ' ⚠ Les règles semblent interdire la promo aussi en commentaire : risque de retrait.' : '';
  if (cta.placement === 'none') return { level: 'info', event: 'cta:none', message: `r/${sub} : ${cta.raison}` };
  if (cta.placement === 'body') {
    return { level: cta.risque ? 'warning' : 'info', event: 'cta:body', message: `CTA placé dans le corps du post r/${sub} (${cta.raison}).${risque}` };
  }
  if (cta.ok) {
    return { level: cta.risque ? 'warning' : 'info', event: 'comment:success', message: `CTA posté en commentaire sous le post r/${sub} (${cta.raison}).${risque}` };
  }
  return { level: 'warning', event: 'comment:failed', message: `CTA non posté en commentaire sur r/${sub} (le post est bien publié) : ${cta.error}` };
}

/**
 * Type de post selon la campagne et le subreddit.
 * Pour Reddit, « liens uniquement » (postType link) accepte aussi les images :
 * une campagne avec image publie donc l'image, et l'URL ne sert que s'il n'y a pas d'image.
 */
export function getPostType(campaignUrl: string, campaignImagePath: string, subreddit: { postType?: string }): string {
  const subType = subreddit.postType || 'any';
  if (subType === 'self') return 'text';
  if (campaignImagePath) return 'image';
  if (campaignUrl) return 'link';
  return subType === 'link' ? 'link' : 'text';
}

export async function runCampaign(campaignId: string, userId: string): Promise<void> {
  if (activeCampaigns.has(campaignId)) throw new Error('Campagne déjà en cours');

  const state: CampaignState = { cancel: false };
  activeCampaigns.set(campaignId, state);

  let browser: Browser | null = null;

  try {
    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      include: {
        account: true,
        subreddits: { where: { selected: true }, include: { subreddit: true } },
      },
    });

    if (!campaign) throw new Error('Campagne introuvable');
    if (!campaign.account) throw new Error('Aucun compte Reddit associé');
    if (campaign.subreddits.length === 0) throw new Error('Aucun subreddit sélectionné');

    await prisma.campaign.update({ where: { id: campaignId }, data: { status: 'running' } });

    let post = await prisma.post.findFirst({ where: { campaignId } });
    if (!post) {
      post = await prisma.post.create({
        data: {
          name: campaign.name,
          title: campaign.title,
          content: campaign.content,
          url: campaign.url,
          type: campaign.imagePath ? 'image' : campaign.url ? 'link' : 'text',
          nsfw: campaign.nsfw,
          campaignId,
          userId,
        },
      });
    }

    browser = await launchBrowser(campaign.account.username);
    // launchBrowser peut repasser en headless s'il n'y a pas d'écran : on lit l'état réel
    const headless = browser.process()?.spawnargs.some(a => a.startsWith('--headless')) ?? false;
    registerBrowser(browser, {
      username: campaign.account.username,
      purpose: 'campaign',
      headless,
      campaignName: campaign.name,
    });
    const captchaTimeoutMs = await getSettingMs('automation.captchaTimeout', 10 * 60 * 1000);
    const page = await browser.newPage();

    await page.goto('https://www.reddit.com', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await delay(1000, 2000);

    // CTA de la campagne, sinon celui du compte Reddit ({telegram_username}, {telegram_url} remplacés)
    const ctaCampagne = campaign.ctaMode === 'none' ? '' : resoudreCta(campaign.account, campaign.ctaText);

    let succeeded = 0;
    let failedCount = 0;
    let skippedCount = 0;

    // Subreddit « liens uniquement » sans URL ni image dans la campagne : rien à publier
    const estIgnore = (s: { postType: string }) => s.postType === 'link' && !campaign.url && !campaign.imagePath;

    for (const [index, cs] of campaign.subreddits.entries()) {
      if (state.cancel) break;

      const sub = cs.subreddit;

      if (estIgnore(sub)) {
        await prisma.executionLog.create({
          data: {
            campaignId,
            userId,
            level: 'warning',
            event: 'publication:skipped',
            message: `r/${sub.name} ignoré — subreddit liens/images uniquement mais ni URL ni image dans la campagne`,
          },
        });
        skippedCount++;
        continue;
      }

      const adaptedTitle = adaptTitle(campaign.title, sub);
      const postType = getPostType(campaign.url, campaign.imagePath, sub);

      const publication = await prisma.publication.create({
        data: {
          campaignId,
          postId: post.id,
          subredditId: cs.subredditId,
          accountId: campaign.account!.id,
          status: 'running',
          operationId: `${campaignId}-${cs.subredditId}-${Date.now()}`,
        },
      });

      await prisma.executionLog.create({
        data: {
          campaignId,
          userId,
          publicationId: publication.id,
          level: 'info',
          event: 'publication:start',
          message: `Publication sur r/${sub.name}... (type: ${postType}${campaign.nsfw ? ', NSFW' : ''}, titre adapté: "${adaptedTitle}")`,
        },
      });

      const { result, cta } = await publierAvecCta(page, {
        subreddit: sub,
        title: adaptedTitle,
        content: campaign.content,
        url: campaign.url,
        type: postType,
        imagePath: campaign.imagePath,
        cta: ctaCampagne,
        ctaMode: campaign.ctaMode,
        options: {
          nsfw: campaign.nsfw,
          subIsNsfw: sub.isNsfw,
          onAntiBot: () => attendreValidationManuelle(page, {
            campaignId, userId, publicationId: publication.id, subreddit: sub.name,
            state, headless, timeoutMs: captchaTimeoutMs,
          }),
        },
      });

      await prisma.publication.update({
        where: { id: publication.id },
        data: {
          status: result.success ? 'published' : 'failed',
          publishedUrl: result.publishedUrl,
          error: result.error,
          screenshotPath: result.screenshotPath,
          executedAt: new Date(),
        },
      });

      await prisma.executionLog.create({
        data: {
          campaignId,
          userId,
          publicationId: publication.id,
          level: result.success ? 'info' : 'error',
          event: result.success ? 'publication:success' : 'publication:failed',
          message: result.success
            ? `Publié sur r/${sub.name}`
            : `Échec sur r/${sub.name}: ${result.error}`,
          metadata: result.screenshotPath ? JSON.stringify({ screenshot: result.screenshotPath }) : '{}',
        },
      });

      if (result.success) {
        succeeded++;

        if (cta) {
          const m = messageCta(sub.name, cta);
          await prisma.executionLog.create({
            data: { campaignId, userId, publicationId: publication.id, level: m.level, event: m.event, message: m.message },
          });
        }

        try {
          const existing = await prisma.subredditWatch.findUnique({
            where: { subredditId_userId: { subredditId: cs.subredditId, userId } },
          });
          if (!existing) {
            await prisma.subredditWatch.create({
              data: { subredditId: cs.subredditId, userId, active: true },
            });
          } else if (!existing.active) {
            await prisma.subredditWatch.update({
              where: { id: existing.id },
              data: { active: true },
            });
          }
        } catch {}
      } else {
        failedCount++;
      }

      // Pause aléatoire avant la publication suivante (aucune après la dernière)
      const suivant = campaign.subreddits.slice(index + 1).find(c => !estIgnore(c.subreddit));
      if (suivant && !state.cancel) {
        const { min, max } = await lireDelais();
        const attente = Math.floor(Math.random() * (max - min + 1)) + min;
        state.nextAt = Date.now() + attente;
        state.nextSubreddit = suivant.subreddit.name;
        if (attente >= 60_000) {
          await prisma.executionLog.create({
            data: {
              campaignId, userId, level: 'info', event: 'campaign:waiting',
              message: `Pause de ${formatDuration(attente)} avant r/${suivant.subreddit.name} (prévue à ${new Date(state.nextAt).toLocaleTimeString('fr-FR')})`,
            },
          });
        }
        await attenteAnnulable(attente, state);
        state.nextAt = undefined;
        state.nextSubreddit = undefined;
      }
    }

    const finalStatus: CampaignStatus = state.cancel
      ? 'completed_with_errors'
      : failedCount === 0 && skippedCount === 0
        ? 'completed'
        : succeeded === 0
          ? 'failed'
          : 'completed_with_errors';

    await prisma.campaign.update({ where: { id: campaignId }, data: { status: finalStatus } });

    await prisma.report.create({
      data: {
        campaignId,
        totalSearched: campaign.subreddits.length,
        totalSelected: campaign.subreddits.length - skippedCount,
        totalSucceeded: succeeded,
        totalFailed: failedCount,
        totalSkipped: skippedCount + (state.cancel ? campaign.subreddits.length - succeeded - failedCount - skippedCount : 0),
      },
    });
  } catch (err) {
    await prisma.campaign.update({ where: { id: campaignId }, data: { status: 'failed' } });
    await prisma.executionLog.create({
      data: {
        campaignId,
        userId,
        level: 'error',
        event: 'campaign:error',
        message: `Erreur campagne: ${String(err)}`,
      },
    });
    await prisma.report.create({
      data: {
        campaignId,
        totalSearched: 0,
        totalSelected: 0,
        totalSucceeded: 0,
        totalFailed: 0,
        totalSkipped: 0,
        error: String(err),
      },
    });
  } finally {
    await browser?.close();
    activeCampaigns.delete(campaignId);
  }
}
