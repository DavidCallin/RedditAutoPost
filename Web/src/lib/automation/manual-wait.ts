import type { Page } from 'puppeteer-core';

/**
 * Pauses « intervention manuelle » : l'outil s'arrête avec Chrome ouvert (visible via
 * l'écran distant) le temps que l'utilisateur fasse une action à la main
 * (valider un CAPTCHA, ajouter l'image), puis reprend.
 */

/** captcha / image : action ponctuelle puis reprise ; publication : mode manuel, l'utilisateur clique Publier */
export type MotifAttente = 'captcha' | 'image' | 'publication';

export interface AttenteManuelle {
  motif: MotifAttente;
  subreddit: string;
  since: number;
  deadline: number;
  message: string;
}

/** État partagé entre l'automatisation et l'interface (bouton Continuer / Annuler) */
export interface ControleAttente {
  cancel: boolean;
  attente?: AttenteManuelle;
  /** L'utilisateur a cliqué « Continuer » dans l'application */
  continuer?: boolean;
}

export type Journal = (level: 'info' | 'warning' | 'error', event: string, message: string) => Promise<unknown>;

export interface OptionsAttente {
  motif: MotifAttente;
  subreddit: string;
  /** Message affiché dans le bandeau et le journal */
  message: string;
  headless: boolean;
  timeoutMs: number;
  /** Détection automatique : l'action a-t-elle été faite ? (doit l'être sur deux vérifications de suite) */
  resolu: () => Promise<boolean>;
  log: Journal;
}

export type IssueAttente = 'auto' | 'confirme' | 'headless' | 'delai' | 'annule';

/**
 * Attend que l'action soit faite (détection automatique) ou confirmée depuis l'application.
 * Ne fait rien en mode invisible : personne ne peut intervenir sur la fenêtre.
 */
export async function attendreIntervention(page: Page, ctrl: ControleAttente, opts: OptionsAttente): Promise<IssueAttente> {
  const ev = opts.motif;
  if (opts.headless) {
    await opts.log('error', `${ev}:headless`, `${opts.message} — mais Chrome tourne en mode invisible : impossible d'intervenir à la main. Mettez « Mode headless » à false dans les paramètres.`);
    return 'headless';
  }

  const deadline = Date.now() + opts.timeoutMs;
  ctrl.continuer = false;
  ctrl.attente = { motif: opts.motif, subreddit: opts.subreddit, since: Date.now(), deadline, message: opts.message };
  await opts.log('warning', `${ev}:waiting`, `Action requise : ${opts.message} L'outil attend jusqu'à ${new Date(deadline).toLocaleTimeString('fr-FR')}.`);
  try { await page.bringToFront(); } catch {}

  let issue: IssueAttente = 'delai';
  let succes = 0;
  try {
    while (Date.now() < deadline) {
      if (ctrl.cancel) { issue = 'annule'; break; }
      if (ctrl.continuer) { issue = 'confirme'; break; }
      await new Promise(r => setTimeout(r, 3000));
      try {
        succes = (await opts.resolu()) ? succes + 1 : 0;
      } catch {
        // page en cours de navigation : on revérifie au tour suivant
      }
      if (succes >= 2) { issue = 'auto'; break; }
    }
  } finally {
    ctrl.attente = undefined;
    ctrl.continuer = false;
  }

  if (issue === 'auto' || issue === 'confirme') {
    await opts.log('info', `${ev}:resolved`, `r/${opts.subreddit} : ${issue === 'auto' ? 'action détectée' : '« Continuer » cliqué dans l\'application'}, reprise de la publication.`);
  } else {
    await opts.log('error', `${ev}:timeout`, issue === 'annule'
      ? `Annulé pendant l'attente (r/${opts.subreddit}).`
      : `Pas d'intervention à temps sur r/${opts.subreddit} : publication abandonnée.`);
  }
  return issue;
}

// ── Publications rapides (page « Publier ») ────────────────────────────────

interface PublicationRapide extends ControleAttente {
  userId: string;
  debut: number;
}

// globalThis : partagé entre toutes les routes API, même si Next les compile séparément
const g = globalThis as unknown as { __publicationsRapides?: Map<string, PublicationRapide> };
const rapides = g.__publicationsRapides ??= new Map();

export function ouvrirPublicationRapide(id: string, userId: string): PublicationRapide {
  const p: PublicationRapide = { userId, debut: Date.now(), cancel: false };
  rapides.set(id, p);
  return p;
}

export function fermerPublicationRapide(id: string): void {
  rapides.delete(id);
}

export function lirePublicationRapide(id: string, userId: string): PublicationRapide | null {
  const p = rapides.get(id);
  return p && p.userId === userId ? p : null;
}
