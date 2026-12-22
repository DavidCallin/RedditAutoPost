/**
 * Garde-fous anti-spam : règles pures (utilisables côté client et serveur).
 * Les valeurs réelles viennent des Paramètres avancés ; ces constantes sont les défauts.
 */

const JOUR = 24 * 60 * 60 * 1000;

export const DEFAUTS_GARDE_FOUS = {
  /** Compte « jeune » : moins de N jours… */
  ageJeuneJours: 30,
  /** …ou moins de N de karma (posts + commentaires) */
  karmaJeune: 100,
  /** Posts maximum par compte sur 24 h glissantes */
  postsParJour: 5,
  postsParJourJeune: 3,
  /** Délai minimal avant de republier dans le même subreddit avec le même compte */
  cooldownSubredditMs: JOUR,
  /** Plancher des délais entre deux publications d'une campagne */
  delaiPlancherMs: 5 * 60 * 1000,
  delaiMinMs: 15 * 60 * 1000,
  delaiMaxMs: 30 * 60 * 1000,
  /** Fenêtre de détection des titres / photos déjà publiés */
  fenetreDoublonsMs: 7 * JOUR,
  /** Retraits « par Reddit » sur 24 h qui mettent le compte en pause */
  retraitsAvantPause: 2,
  /** Mots-clés de subreddits à risque (nom du subreddit, sans tenir compte de _ et -) */
  listeNoire: 'wifetrade, trade, exposed, leak, creep, revenge, candid, upskirt, hiddencam, exgf',
};

export const CLES_GARDE_FOUS = {
  ageJeuneJours: 'security.youngAccountDays',
  karmaJeune: 'security.youngAccountKarma',
  postsParJour: 'security.maxPostsPerDay',
  postsParJourJeune: 'security.maxPostsPerDayYoung',
  cooldownSubredditMs: 'security.subredditCooldown',
  delaiPlancherMs: 'automation.delayFloor',
  fenetreDoublonsMs: 'security.duplicateWindow',
  retraitsAvantPause: 'security.removalsBeforePause',
  listeNoire: 'security.subredditBlacklist',
} as const;

export type GardeFous = typeof DEFAUTS_GARDE_FOUS;

function normaliserNom(s: string): string {
  return s.toLowerCase().replace(/^\/?r\//, '').replace(/[\s_-]+/g, '');
}

export function motsListeNoire(liste: string): string[] {
  return liste.split(/[,\n;]+/).map(normaliserNom).filter(m => m.length >= 3);
}

/** Mot-clé de la liste noire contenu dans le nom du subreddit, ou null */
export function subredditARisque(nom: string, liste: string | string[]): string | null {
  const n = normaliserNom(nom);
  const mots = Array.isArray(liste) ? liste : motsListeNoire(liste);
  return mots.find(m => n.includes(m)) ?? null;
}

/**
 * CTA sans lien pour un compte jeune : les liens (t.me, http…) partent très souvent dans
 * le filtre anti-spam de Reddit. Le nom d'utilisateur Telegram reste.
 */
export function ctaSansLien(cta: string): string {
  return cta
    .replace(/\bhttps?:\/\/\S+/gi, '')
    .replace(/\b(?:www\.)?(?:t|telegram)\.me\/\S+/gi, '')
    .replace(/\b[\w-]+\.(?:com|me|net|org|io|fr|link|ly|bio)\/\S*/gi, '')
    // séparateurs orphelins laissés par le retrait : « ·  · », « 👉 · », fin de ligne
    .replace(/(\s*[·|•\-–—]\s*){2,}/g, ' · ')
    .replace(/[ \t]*[·|•–—][ \t]*$/gm, '')
    .replace(/^[ \t]*[·|•–—][ \t]*/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** Titres d'une campagne : un par ligne, utilisés à tour de rôle */
export function titresCampagne(titre: string): string[] {
  const t = titre.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  return t.length ? t : [titre.trim()];
}

// new RegExp : \p{…} n'est pas accepté en littéral avec la cible ES2017 du projet
const NON_ALPHANUM = new RegExp('[^\\p{L}\\p{N}]+', 'gu');

export function titreNormalise(t: string): string {
  return t.toLowerCase().replace(/\[[^\]]*\]/g, '').replace(NON_ALPHANUM, ' ').trim();
}

export interface SanteCompte {
  healthState: string;
  redditCreatedAt: string | Date | null;
  linkKarma: number;
  commentKarma: number;
}

/** Le compte est-il « jeune » selon les seuils ? (inconnu = non) */
export function estJeune(c: SanteCompte, g: Pick<GardeFous, 'ageJeuneJours' | 'karmaJeune'>): boolean {
  if (!c.redditCreatedAt) return false;
  const ageJours = (Date.now() - new Date(c.redditCreatedAt).getTime()) / JOUR;
  return ageJours < g.ageJeuneJours || c.linkKarma + c.commentKarma < g.karmaJeune;
}

export const LIBELLES_SANTE: Record<string, string> = {
  ok: 'Compte sain',
  young: 'Compte jeune',
  shadowban: 'Shadowban',
  suspended: 'Suspendu / restreint',
  unknown: 'Non vérifié',
};
