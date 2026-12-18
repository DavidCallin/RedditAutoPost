import { type Page } from 'puppeteer-core';
import { prisma } from '@/lib/db';

export interface FlairOption {
  id: string;
  text: string;
  textEditable: boolean;
  type: string;
}

export interface SubredditInfo {
  name: string;
  subscribers: number;
  submissionType: string;
  isNsfw: boolean;
  isAccessible: boolean;
  flairRequired: boolean;
  titleRequired: string[];
  titleBlacklist: string[];
  rules: any[];
  postingRules: any;
  flairs: FlairOption[];
}

// ─── Requêtes JSON Reddit avec gestion des erreurs et des limites ─────

export type CodeErreurReddit =
  | 'rate_limited' | 'unauthorized' | 'forbidden' | 'blocked' | 'nsfw_gate'
  | 'not_found' | 'private' | 'server' | 'network';

export const MESSAGES_ERREUR_REDDIT: Record<CodeErreurReddit, string> = {
  rate_limited: 'Limité par Reddit (trop de requêtes) : réessayez dans 10 à 15 minutes',
  unauthorized: 'Session Reddit non valide : reconnectez le compte (page Comptes)',
  forbidden: 'Accès refusé par Reddit (session, IP ou anti-bot)',
  blocked: 'Bloqué par Reddit (page anti-bot au lieu des données) : ouvrez Reddit dans le navigateur du compte pour valider',
  nsfw_gate: 'Vérification d\'âge Reddit : activez « Afficher le contenu pour adultes (NSFW) » dans les préférences du compte Reddit',
  not_found: 'Subreddit introuvable ou banni',
  private: 'Subreddit privé ou en quarantaine',
  server: 'Reddit indisponible (erreur serveur)',
  network: 'Erreur réseau vers Reddit',
};

/** Erreurs qui touchent toutes les requêtes (inutile de continuer la série) */
export const ERREURS_SYSTEMIQUES: CodeErreurReddit[] = ['rate_limited', 'unauthorized', 'blocked', 'nsfw_gate'];

/** Erreurs propres à un subreddit (les autres peuvent fonctionner) */
export const ERREURS_SUBREDDIT: CodeErreurReddit[] = ['not_found', 'private'];

export class RedditError extends Error {
  constructor(public code: CodeErreurReddit, public status: number, detail = '') {
    super(`${MESSAGES_ERREUR_REDDIT[code]}${status ? ` (HTTP ${status})` : ''}${detail ? ` — ${detail}` : ''}`);
    this.name = 'RedditError';
  }
}

interface ReponseBrute {
  status: number;
  data: any;
  url: string;
  extrait: string;
  retryAfter: number | null;
  remaining: number | null;
  reset: number | null;
  erreurReseau: string;
}

async function requeteBrute(page: Page, chemin: string): Promise<ReponseBrute> {
  return page.evaluate(async (p) => {
    try {
      const r = await fetch(p, { credentials: 'include' });
      const entetes: Record<string, number | null> = {};
      for (const h of ['retry-after', 'x-ratelimit-remaining', 'x-ratelimit-reset']) {
        const v = parseFloat(r.headers.get(h) ?? '');
        entetes[h] = isNaN(v) ? null : v;
      }
      const texte = await r.text();
      let data: any = null;
      try { data = JSON.parse(texte); } catch { data = null; }
      return {
        status: r.status, data, url: r.url,
        extrait: data ? '' : texte.slice(0, 600).toLowerCase(),
        retryAfter: entetes['retry-after'], remaining: entetes['x-ratelimit-remaining'], reset: entetes['x-ratelimit-reset'],
        erreurReseau: '',
      };
    } catch (e) {
      return { status: 0, data: null, url: p, extrait: '', retryAfter: null, remaining: null, reset: null, erreurReseau: String(e) };
    }
  }, chemin);
}

/** Code d'erreur d'une réponse, ou null si elle est exploitable. */
export function classerReponse(rep: { status: number; data: any; url: string; extrait: string }): CodeErreurReddit | null {
  if (rep.status === 0) return 'network';
  if (rep.status === 429) return 'rate_limited';
  if (rep.status === 401) return 'unauthorized';
  if (rep.status === 403) {
    const raison = String(rep.data?.reason || '').toLowerCase();
    if (raison === 'private' || raison === 'quarantined' || raison === 'gold_only') return 'private';
    if (raison === 'banned') return 'not_found';
    if (!rep.data) return 'blocked';
    return 'forbidden';
  }
  if (rep.status === 404) return 'not_found';
  if (rep.status >= 500) return 'server';
  if (rep.status !== 200) return 'forbidden';
  if (!rep.data) {
    if (/over18/.test(rep.url) || /over18|are you over 18|adult content/.test(rep.extrait)) return 'nsfw_gate';
    return 'blocked';
  }
  return null;
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
const ATTENTE_MAX_S = 90;

/**
 * GET JSON sur reddit.com depuis la page (cookies du compte).
 * - 429 : attend (Retry-After / x-ratelimit-reset, sinon 15 s puis 45 s) et réessaie 2 fois ;
 * - erreur serveur : réessaie une fois ;
 * - quota presque épuisé (x-ratelimit-remaining) : attend la remise à zéro avant de continuer.
 * Lève une RedditError (avec le code HTTP) si la réponse reste inexploitable.
 */
export async function redditJson<T = any>(page: Page, chemin: string): Promise<T> {
  const attentes429 = [15, 45];
  for (let essai = 0; ; essai++) {
    const rep = await requeteBrute(page, chemin);

    if (rep.remaining !== null && rep.remaining < 3 && rep.reset !== null) {
      await pause(Math.min(rep.reset + 1, ATTENTE_MAX_S) * 1000);
    }

    const code = classerReponse(rep);
    if (!code) return rep.data as T;

    if (code === 'rate_limited' && essai < attentes429.length) {
      const attente = rep.retryAfter ?? rep.reset ?? attentes429[essai];
      await pause(Math.min(Math.max(attente, 5), ATTENTE_MAX_S) * 1000);
      continue;
    }
    if ((code === 'server' || code === 'network') && essai < 1) {
      await pause(5000);
      continue;
    }
    throw new RedditError(code, rep.status, rep.erreurReseau);
  }
}

/** Erreur propre au subreddit (introuvable, privé) : on peut passer au suivant. */
export function estErreurSubreddit(e: unknown): boolean {
  return e instanceof RedditError && ERREURS_SUBREDDIT.includes(e.code);
}

function formaterRegles(data: any): any[] {
  return (data?.rules || []).map((rule: any) => ({
    title: rule.short_name,
    description: (rule.description || '').slice(0, 500),
    kind: rule.kind,
  }));
}

/**
 * Infos, règles et exigences de publication d'un subreddit.
 * Retourne null si le subreddit est introuvable / privé ; lève une RedditError
 * si Reddit refuse la requête (limite, anti-bot, session…), pour ne jamais
 * enregistrer des règles vides par erreur.
 */
export async function fetchSubredditRules(page: Page, subredditName: string): Promise<SubredditInfo | null> {
  let aboutData: any;
  try {
    aboutData = await redditJson(page, `/r/${subredditName}/about.json`);
  } catch (e) {
    if (estErreurSubreddit(e)) return null;
    throw e;
  }
  const d = aboutData?.data;
  if (!d?.display_name) return null;
  const about = {
    name: d.display_name as string,
    subscribers: (d.subscribers ?? 0) as number,
    submissionType: (d.submission_type ?? 'any') as string,
    isNsfw: (d.over18 ?? false) as boolean,
  };

  await pause(1000);

  let requirements: any = null;
  try {
    requirements = await redditJson(page, `/api/v1/${subredditName}/post_requirements.json`);
  } catch (e) {
    if (e instanceof RedditError && ERREURS_SYSTEMIQUES.includes(e.code)) throw e;
  }

  await pause(1000);

  // Règles indispensables (filtre promo, placement du CTA) : pas de valeur par défaut
  const rules = formaterRegles(await redditJson(page, `/r/${subredditName}/about/rules.json`));

  await pause(1000);

  let flairs: FlairOption[] = [];
  try {
    const data = await redditJson(page, `/r/${subredditName}/api/link_flair_v2.json`);
    if (Array.isArray(data)) {
      flairs = data.map((f: any) => ({
        id: f.id || '',
        text: f.text || '',
        textEditable: f.text_editable ?? false,
        type: f.type || 'text',
      })).filter((f: FlairOption) => f.id && f.text);
    }
  } catch (e) {
    if (e instanceof RedditError && ERREURS_SYSTEMIQUES.includes(e.code)) throw e;
  }

  return {
    name: about.name,
    subscribers: about.subscribers,
    submissionType: about.submissionType,
    isNsfw: about.isNsfw,
    isAccessible: true,
    flairRequired: requirements?.is_flair_required ?? false,
    titleRequired: requirements?.title_required_strings ?? [],
    titleBlacklist: requirements?.title_blacklisted_strings ?? [],
    rules: rules || [],
    postingRules: requirements,
    flairs: flairs || [],
  };
}

export async function updateSubredditRules(subredditId: string, info: SubredditInfo): Promise<void> {
  await prisma.subreddit.update({
    where: { id: subredditId },
    data: {
      subscribers: info.subscribers,
      postType: info.submissionType,
      flairRequired: info.flairRequired,
      titleRequired: JSON.stringify(info.titleRequired),
      titleBlacklist: JSON.stringify(info.titleBlacklist),
      rules: JSON.stringify(info.rules),
      postingRules: JSON.stringify({ ...(info.postingRules || {}), flairs: info.flairs || [] }),
      accessibility: 'public',
      isAccessible: true,
      isNsfw: info.isNsfw,
      lastRulesCheck: new Date(),
      lastChecked: new Date(),
    },
  });
}

export async function searchSubreddits(page: Page, keywords: string, limit = 25): Promise<Array<{ name: string; subscribers: number; isNsfw: boolean; description: string }>> {
  const data = await redditJson(page, `/subreddits/search.json?q=${encodeURIComponent(keywords)}&limit=${limit}&include_over_18=on`);
  return (data?.data?.children || []).map((c: any) => ({
    name: c.data.display_name,
    subscribers: c.data.subscribers ?? 0,
    isNsfw: c.data.over18 ?? false,
    description: (c.data.public_description || '').slice(0, 200),
    type: c.data.subreddit_type,
  })).filter((x: any) => x.type === 'public');
}

/**
 * Version légère de fetchSubredditRules : uniquement les règles et post_requirements,
 * pour juger si un subreddit accepte la promo avant de le suivre.
 * null si le subreddit est introuvable / privé ; RedditError si Reddit refuse.
 */
export async function fetchReglesPromo(page: Page, subredditName: string): Promise<{ rules: any[]; postingRules: any } | null> {
  let rules: any[];
  try {
    rules = formaterRegles(await redditJson(page, `/r/${subredditName}/about/rules.json`));
  } catch (e) {
    if (estErreurSubreddit(e)) return null;
    throw e;
  }
  await pause(600);
  let postingRules: any = {};
  try {
    postingRules = await redditJson(page, `/api/v1/${subredditName}/post_requirements.json`);
  } catch (e) {
    if (e instanceof RedditError && ERREURS_SYSTEMIQUES.includes(e.code)) throw e;
  }
  return { rules, postingRules };
}
