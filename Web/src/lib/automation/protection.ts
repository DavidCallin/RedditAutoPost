import type { Page } from 'puppeteer-core';
import { prisma } from '@/lib/db';
import { formatDuration } from '@/lib/duration';
import {
  CLES_GARDE_FOUS, DEFAUTS_GARDE_FOUS, estJeune, motsListeNoire, titreNormalise,
  type GardeFous,
} from '@/lib/garde-fous';

/**
 * Garde-fous anti-spam côté serveur : santé du compte, quotas, délai par subreddit,
 * doublons, pause automatique après des retraits « par Reddit ».
 */

export async function lireGardeFous(): Promise<GardeFous> {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.values(CLES_GARDE_FOUS) } } });
  const v = new Map(rows.map(r => [r.key, r.value]));
  const nombre = (cle: keyof typeof CLES_GARDE_FOUS) => {
    const n = parseInt(v.get(CLES_GARDE_FOUS[cle]) || '', 10);
    return Number.isFinite(n) && n >= 0 ? n : DEFAUTS_GARDE_FOUS[cle] as number;
  };
  const liste = v.get(CLES_GARDE_FOUS.listeNoire);
  return {
    ...DEFAUTS_GARDE_FOUS,
    ageJeuneJours: nombre('ageJeuneJours'),
    karmaJeune: nombre('karmaJeune'),
    postsParJour: Math.max(1, nombre('postsParJour')),
    postsParJourJeune: Math.max(1, nombre('postsParJourJeune')),
    cooldownSubredditMs: nombre('cooldownSubredditMs'),
    delaiPlancherMs: nombre('delaiPlancherMs'),
    fenetreDoublonsMs: nombre('fenetreDoublonsMs'),
    retraitsAvantPause: Math.max(1, nombre('retraitsAvantPause')),
    listeNoire: liste === undefined ? DEFAUTS_GARDE_FOUS.listeNoire : liste,
  };
}

export async function motsListeNoireActuels(): Promise<string[]> {
  return motsListeNoire((await lireGardeFous()).listeNoire);
}

// ── Santé du compte ───────────────────────────────────────────────────────

export interface BilanSante {
  etat: 'ok' | 'young' | 'shadowban' | 'suspended' | 'unknown';
  jeune: boolean;
  /** Explication lisible (ce qui a été vu, quoi faire) */
  message: string;
}

interface ReponseSante {
  me: { name?: string; created_utc?: number; link_karma?: number; comment_karma?: number; has_verified_email?: boolean; is_suspended?: boolean } | null;
  /** Code HTTP de /api/me.json (0 = erreur réseau) */
  meStatus: number;
  /** Profil vu sans être connecté : 200, 404 (invisible = shadowban), autre = indéterminé */
  publicStatus: number;
  publicSuspendu: boolean;
}

type DonneesMe = NonNullable<ReponseSante['me']>;

/** fetch JSON dans la page (cookies inclus ou non) : { status, data } ; status 0 = erreur réseau / CORS */
async function jsonDansPage(page: Page, url: string, cookies: boolean): Promise<{ status: number; data: any }> {
  return page.evaluate(async (u: string, avec: boolean) => {
    try {
      const r = await fetch(u, { credentials: avec ? 'include' : 'omit', headers: { Accept: 'application/json' } });
      const texte = await r.text();
      let data: any = null;
      try { data = JSON.parse(texte); } catch {}
      return { status: r.status, data };
    } catch {
      return { status: 0, data: null };
    }
  }, url, cookies);
}

/**
 * Lit le compte connecté puis son profil vu par un visiteur anonyme. Plusieurs sources,
 * car Reddit ne répond pas partout de la même façon :
 *  1. www.reddit.com/api/me.json (session)
 *  2. old.reddit.com/api/me.json (session) dans un onglet à part
 *  3. le profil /user/<nom>/about.json (session) : âge et karma, sans l'e-mail
 * Le test du shadowban (profil sans cookies) n'est concluant que sur un 404.
 */
async function lireSante(page: Page, username: string): Promise<ReponseSante> {
  const profil = `https://www.reddit.com/user/${encodeURIComponent(username)}/about.json?raw_json=1`;
  const nomDe = (d: any): string | undefined => d?.data?.name ?? d?.name;

  let meStatus = 0;
  let me: DonneesMe | null = null;
  const www = await jsonDansPage(page, 'https://www.reddit.com/api/me.json?raw_json=1', true);
  meStatus = www.status;
  if (nomDe(www.data)) me = www.data.data ?? www.data;

  if (!me) {
    const onglet = await page.browser().newPage();
    try {
      await onglet.goto('https://old.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 25000 });
      const old = await jsonDansPage(onglet, '/api/me.json?raw_json=1', true);
      if (old.status) meStatus = old.status;
      if (nomDe(old.data)) me = old.data.data ?? old.data;
    } catch {
      // onglet bloqué : on passe à la source suivante
    } finally {
      await onglet.close().catch(() => {});
    }
  }

  if (!me) {
    const p = await jsonDansPage(page, profil, true);
    if (p.status) meStatus = p.status;
    const d = p.data?.data;
    // Profil vu avec la session : même compte que le profil Chrome ? (sinon on ne conclut rien)
    if (d?.name) me = { name: d.name, created_utc: d.created_utc, link_karma: d.link_karma, comment_karma: d.comment_karma, is_suspended: d.is_suspended };
  }

  const anonyme = await jsonDansPage(page, profil, false);
  return {
    me, meStatus,
    publicStatus: anonyme.status,
    publicSuspendu: anonyme.data?.data?.is_suspended === true,
  };
}

/**
 * Vérifie le compte sur Reddit et enregistre le résultat (page ouverte sur reddit.com,
 * avec la session du compte). Un résultat indéterminé ne bloque rien.
 */
export async function verifierSanteCompte(page: Page, accountId: string): Promise<BilanSante> {
  const account = await prisma.redditAccount.findUniqueOrThrow({ where: { id: accountId } });
  const g = await lireGardeFous();
  let r: ReponseSante;
  try {
    r = await lireSante(page, account.username);
  } catch (e) {
    return { etat: (account.healthState as BilanSante['etat']) || 'unknown', jeune: false, message: `Vérification impossible (${String(e).slice(0, 120)}), réessayez.` };
  }

  const me = r.me?.name ? r.me : null;
  const autreCompte = me && me.name!.toLowerCase() !== account.username.toLowerCase();
  const data: Record<string, unknown> = { healthCheckedAt: new Date() };
  if (me && !autreCompte) {
    if (me.created_utc) data.redditCreatedAt = new Date(me.created_utc * 1000);
    data.linkKarma = me.link_karma ?? 0;
    data.commentKarma = me.comment_karma ?? 0;
    // E-mail inconnu quand seul le profil public a répondu : on garde la dernière valeur connue
    if (me.has_verified_email !== undefined) data.emailVerified = me.has_verified_email === true;
  }

  let etat: BilanSante['etat'];
  let message: string;
  const suspendu = (me && !autreCompte && me.is_suspended === true) || r.publicSuspendu;
  if (suspendu) {
    etat = 'suspended';
    message = 'Compte suspendu ou restreint par Reddit : aucune publication possible. '
      + 'Regardez d\'abord les notifications du compte sur reddit.com : si Reddit demande de vérifier que vous êtes humain '
      + '(« Verify your account »), faites-le depuis votre téléphone ou ordinateur habituel (vérification humaine, pas « register as an app »), '
      + 'puis cliquez à nouveau sur « Santé ». Sinon, c\'est une vraie suspension : faites appel sur https://www.reddit.com/appeals.';
  } else if (r.publicStatus === 404) {
    etat = 'shadowban';
    message = 'Profil introuvable pour un visiteur non connecté : le compte est probablement en shadowban (ses posts sont invisibles). Publications bloquées. Faites appel sur https://www.reddit.com/appeals.';
  } else if (!me || autreCompte) {
    etat = 'unknown';
    message = autreCompte
      ? `Le profil Chrome est connecté à u/${me!.name}, pas à u/${account.username} : reconnectez le compte.`
      : r.meStatus === 200 || r.meStatus === 401
        ? 'Session Reddit absente : connectez le compte (Connexion auto) pour vérifier sa santé.'
        : `Reddit a refusé la lecture du compte (${r.meStatus ? `HTTP ${r.meStatus}` : 'erreur réseau'}) : réessayez dans quelques minutes.`;
  } else {
    const fusion = { ...account, ...data } as typeof account;
    const jeune = estJeune(fusion, g);
    etat = jeune ? 'young' : 'ok';
    const ageJ = fusion.redditCreatedAt ? Math.floor((Date.now() - fusion.redditCreatedAt.getTime()) / 86_400_000) : null;
    const karma = fusion.linkKarma + fusion.commentKarma;
    message = jeune
      ? `Compte jeune (${ageJ ?? '?'} j, ${karma} karma ; seuils ${g.ageJeuneJours} j / ${g.karmaJeune} karma) : ${g.postsParJourJeune} posts/jour max et CTA sans lien.`
      : `Compte sain (${ageJ ?? '?'} j, ${karma} karma).`;
    if (!fusion.emailVerified) message += ' ⚠ E-mail non vérifié : vérifiez-le dans les paramètres Reddit, le filtre anti-spam est plus sévère sans.';
    if (r.publicStatus !== 200) message += ' (Test du shadowban indéterminé : Reddit a refusé la requête anonyme.)';
  }

  data.healthState = etat;
  await prisma.redditAccount.update({ where: { id: accountId }, data });
  return { etat, jeune: etat === 'young', message };
}

/** Vérifie la santé si le dernier relevé date de plus de `maxAgeMs` ; sinon reprend le relevé enregistré. */
export async function santeAJour(page: Page, accountId: string, maxAgeMs = 6 * 60 * 60 * 1000): Promise<BilanSante> {
  const a = await prisma.redditAccount.findUniqueOrThrow({ where: { id: accountId } });
  if (!a.healthCheckedAt || Date.now() - a.healthCheckedAt.getTime() > maxAgeMs || a.healthState === 'unknown') {
    return verifierSanteCompte(page, accountId);
  }
  const g = await lireGardeFous();
  const etat = (a.healthState === 'ok' || a.healthState === 'young')
    ? (estJeune(a, g) ? 'young' : 'ok')
    : a.healthState as BilanSante['etat'];
  return { etat, jeune: etat === 'young', message: '' };
}

/** Message d'erreur si le compte ne doit pas publier (pause, shadowban, suspension), sinon null */
export function blocageCompte(a: { username: string; pausedAt: Date | null; pauseReason: string; healthState: string }): string | null {
  if (a.pausedAt) {
    return `u/${a.username} est en pause depuis le ${a.pausedAt.toLocaleString('fr-FR')} : ${a.pauseReason} Reprenez-le dans Comptes Reddit quand c'est réglé.`;
  }
  if (a.healthState === 'shadowban') return `u/${a.username} semble en shadowban : publications bloquées. Vérifiez-le dans Comptes Reddit et faites appel sur https://www.reddit.com/appeals.`;
  if (a.healthState === 'suspended') {
    return `u/${a.username} est suspendu ou restreint par Reddit : publications impossibles. Si Reddit demande de vérifier que vous êtes humain (notifications du compte), faites-le puis cliquez sur « Santé » dans Comptes Reddit ; sinon, faites appel sur https://www.reddit.com/appeals.`;
  }
  return null;
}

// ── Quotas, délai par subreddit, doublons ─────────────────────────────────

const JOUR = 24 * 60 * 60 * 1000;

export interface Quota {
  utilises: number;
  max: number;
  /** Quand une place se libère (le plus ancien post des 24 h sort de la fenêtre) */
  libreA: Date | null;
}

export async function quotaCompte(accountId: string, jeune: boolean, g?: GardeFous): Promise<Quota> {
  const gf = g ?? await lireGardeFous();
  const max = jeune ? gf.postsParJourJeune : gf.postsParJour;
  const depuis = new Date(Date.now() - JOUR);
  const posts = await prisma.publication.findMany({
    where: { accountId, status: 'published', executedAt: { gte: depuis } },
    select: { executedAt: true },
    orderBy: { executedAt: 'asc' },
  });
  const libreA = posts.length >= max ? new Date(posts[posts.length - max].executedAt!.getTime() + JOUR) : null;
  return { utilises: posts.length, max, libreA };
}

export function messageQuota(q: Quota, jeune: boolean): string {
  return `Quota atteint : ${q.utilises}/${q.max} posts sur 24 h pour ce compte${jeune ? ' (compte jeune)' : ''}. Prochaine place libre vers ${q.libreA?.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) ?? '?'}${q.libreA && q.libreA.getTime() - Date.now() > 12 * 3600_000 ? ` le ${q.libreA.toLocaleDateString('fr-FR')}` : ''}.`;
}

/** Date jusqu'à laquelle le compte ne doit pas republier dans ce subreddit, ou null */
export async function cooldownSubreddit(accountId: string, subredditId: string, g?: GardeFous): Promise<Date | null> {
  const gf = g ?? await lireGardeFous();
  if (gf.cooldownSubredditMs <= 0) return null;
  const dernier = await prisma.publication.findFirst({
    where: { accountId, subredditId, status: 'published', executedAt: { gte: new Date(Date.now() - gf.cooldownSubredditMs) } },
    orderBy: { executedAt: 'desc' },
    select: { executedAt: true },
  });
  return dernier ? new Date(dernier.executedAt!.getTime() + gf.cooldownSubredditMs) : null;
}

export function messageCooldown(sub: string, jusqua: Date, g: GardeFous): string {
  return `Déjà publié sur r/${sub} par ce compte il y a moins de ${formatDuration(g.cooldownSubredditMs)} : prochaine publication possible le ${jusqua.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}.`;
}

export interface Doublons {
  titres: Array<{ titre: string; subreddit: string; date: Date }>;
  image: { subreddit: string; date: Date; fois: number } | null;
}

/** Titres ou photo déjà publiés par ce compte récemment (fenêtre « doublons ») */
export async function chercherDoublons(accountId: string, titres: string[], imagePath: string, g?: GardeFous): Promise<Doublons> {
  const gf = g ?? await lireGardeFous();
  const pubs = await prisma.publication.findMany({
    where: { accountId, status: 'published', executedAt: { gte: new Date(Date.now() - gf.fenetreDoublonsMs) } },
    select: { title: true, imagePath: true, executedAt: true, subreddit: { select: { name: true } }, post: { select: { title: true } } },
    orderBy: { executedAt: 'desc' },
  });
  const voulus = new Map(titres.filter(Boolean).map(t => [titreNormalise(t), t]));
  const vus = new Set<string>();
  const res: Doublons = { titres: [], image: null };
  for (const p of pubs) {
    const publie = titreNormalise(p.title || p.post.title.split('\n')[0] || '');
    const t = voulus.get(publie);
    if (t && !vus.has(publie)) {
      vus.add(publie);
      res.titres.push({ titre: t, subreddit: p.subreddit.name, date: p.executedAt! });
    }
  }
  if (imagePath) {
    const memes = pubs.filter(p => p.imagePath === imagePath);
    if (memes.length) res.image = { subreddit: memes[0].subreddit.name, date: memes[0].executedAt!, fois: memes.length };
  }
  return res;
}

// ── Pause automatique ─────────────────────────────────────────────────────

/**
 * Appelé quand un post passe à « retiré par Reddit » : au-delà du seuil de retraits
 * sur 24 h, le compte est mis en pause (plus de publication jusqu'à la reprise manuelle).
 * Retourne true si le compte vient d'être mis en pause.
 */
export async function enregistrerRetraitReddit(accountId: string): Promise<boolean> {
  const g = await lireGardeFous();
  const n = await prisma.publication.count({
    where: { accountId, postState: 'removed_spam', removedAt: { gte: new Date(Date.now() - JOUR) } },
  });
  if (n < g.retraitsAvantPause) return false;
  const res = await prisma.redditAccount.updateMany({
    where: { id: accountId, pausedAt: null },
    data: {
      pausedAt: new Date(),
      pauseReason: `${n} posts retirés par les filtres de Reddit en 24 h. Vérifiez le shadowban (bouton « Santé »), espacez les posts, évitez les liens et laissez le compte gagner du karma avant de reprendre.`,
    },
  });
  return res.count > 0;
}

export async function reprendreCompte(accountId: string, userId: string): Promise<boolean> {
  const res = await prisma.redditAccount.updateMany({
    where: { id: accountId, userId },
    data: { pausedAt: null, pauseReason: '' },
  });
  return res.count > 0;
}
