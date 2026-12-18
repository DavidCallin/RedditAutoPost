/**
 * CTA (appel à l'action vers Telegram) : résolution du texte et choix de son
 * emplacement (corps du post ou premier commentaire) selon les règles du subreddit.
 * Module pur : utilisable côté serveur et côté client (aperçus).
 */

export type CtaMode = 'auto' | 'body' | 'comment' | 'none';
export type CtaPlacement = 'body' | 'comment' | 'none';

export const CTA_MODES: { value: CtaMode; label: string }[] = [
  { value: 'auto', label: 'Automatique (selon les règles du subreddit)' },
  { value: 'body', label: 'Toujours dans le corps du post' },
  { value: 'comment', label: 'Toujours en premier commentaire' },
  { value: 'none', label: 'Pas de CTA' },
];

export const CTA_VARIABLES = ['{telegram_username}', '{telegram_url}'] as const;

export const DEFAULT_CTA_TEMPLATE =
  "Everything I can't post here is on my Telegram 👉 {telegram_username} · {telegram_url} · 18+";

export interface CtaAccount {
  ctaText?: string | null;
  telegramUrl?: string | null;
  telegramUsername?: string | null;
}

/** « Salome_babby », « @Salome_babby » ou « t.me/Salome_babby » → « @Salome_babby » */
export function normaliserUsername(brut: string): string {
  const v = (brut || '').trim().replace(/^(https?:\/\/)?(www\.)?(t|telegram)\.me\//i, '').replace(/^@+/, '').replace(/\/+$/, '');
  return v ? `@${v}` : '';
}

/** Lien Telegram : celui saisi, sinon déduit du nom d'utilisateur. */
export function normaliserUrl(url: string, username: string): string {
  const u = (url || '').trim();
  if (u) return /^https?:\/\//i.test(u) ? u : `https://${u.replace(/^\/+/, '')}`;
  const nom = normaliserUsername(username).slice(1);
  return nom ? `https://t.me/${nom}` : '';
}

/**
 * Texte final du CTA. `override` (CTA de la campagne) prime sur celui du compte ;
 * sans texte mais avec un Telegram renseigné, le modèle par défaut est utilisé.
 * Retourne '' s'il n'y a rien à publier.
 */
export function resoudreCta(account: CtaAccount | null | undefined, override?: string | null): string {
  const lienTme = /^(https?:\/\/)?(www\.)?(t|telegram)\.me\/[^/?#\s]+/i.test((account?.telegramUrl || '').trim());
  const username = normaliserUsername(account?.telegramUsername || (lienTme ? account?.telegramUrl || '' : ''));
  const url = normaliserUrl(account?.telegramUrl || '', account?.telegramUsername || '');
  let modele = (override || '').trim() || (account?.ctaText || '').trim();
  if (!modele) {
    if (!username && !url) return '';
    modele = DEFAULT_CTA_TEMPLATE;
  }
  return modele
    .replace(/\{telegram_username\}/gi, username)
    .replace(/\{telegram_url\}/gi, url)
    // séparateurs orphelins si une variable est vide
    .replace(/(\s*·\s*){2,}/g, ' · ')
    .replace(/\s*·\s*$/gm, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

// Constructeur (et non littéral) : la cible TypeScript ES2017 refuse les classes \p{…} littérales
const EMOJIS = new RegExp('[\\p{Extended_Pictographic}\\u{1F1E6}-\\u{1F1FF}\\u{FE0F}\\u{200D}\\u{20E3}]', 'gu');

export function retirerEmojis(texte: string): string {
  return texte
    .replace(EMOJIS, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^ +| +$/gm, '')
    .trim();
}

// ─── Lecture des règles du subreddit ────────────────────────────────

interface RegleSub { title?: string; description?: string; short_name?: string; violation_reason?: string }

export interface SubPourCta {
  name?: string;
  postType?: string;
  rules?: string | RegleSub[] | null;
  postingRules?: string | Record<string, any> | null;
}

/** Règle qui interdit la promo / la mention de comptes (réseaux, OnlyFans, Telegram…) */
const MOTIFS_PROMO: RegExp[] = [
  /self[\s-]?promo/,
  /auto[\s-]?promo/,
  /\badvertis/,
  /\bpublicit/,
  /\bpas de (pub|promo)/,
  /\bselling\b|\bsellers?\b/,
  /\bpromot(e|es|ing|ion)\b/,
  /social media|r[ée]seaux sociaux/,
  /\b(onlyfans|only fans|fansly|telegram|patreon|mym)\b/,
  /\b(snapchat|snap|instagram|insta|twitter|kik|tiktok)\s*(accounts?|usernames?|handles?|links?|ids?)\b/,
  /\b(link|mention)\w*\s+(to\s+)?(your\s+)?(own\s+)?(reddit\s+)?(profiles?|accounts?|socials?|pages?)/,
];

/** La même règle vise aussi les commentaires (ou « partout ») */
const MOTIF_COMMENTAIRES = /comment|anywhere|everywhere|partout/;

/** Formulation d'interdiction (prime sur toute formulation permissive) */
const MOTIF_INTERDICTION = /\b(no|not|don'?t|never|forbidden|prohibited|banned?|removed?|disallowed|interdite?s?|pas de|ne pas|jamais)\b/;

/** Formulation permissive : « sellers welcome », « promotion allowed », « feel free to link your OF »… */
const MOTIF_PERMISSION = /welcome|\ballowed\b|\bpermitted\b|feel free|\byou (may|can)\b|encouraged|\bok to\b|autoris|bienvenue/;

function parseJson<T>(v: unknown, defaut: T): T {
  if (v == null) return defaut;
  if (typeof v !== 'string') return v as T;
  try { return JSON.parse(v) as T; } catch { return defaut; }
}

function texteRegle(r: RegleSub): string {
  return `${r.title || r.short_name || ''} ${r.description || ''} ${r.violation_reason || ''}`.toLowerCase();
}

export interface AnalyseRegles {
  /** Une règle interdit la promo / la mention de comptes */
  promoInterdite: boolean;
  /** …et précise que c'est interdit aussi en commentaire / partout */
  promoInterditeCommentaires: boolean;
  /** Titre de la règle détectée */
  reglePromo: string;
  /** Une règle autorise explicitement la promo (« sellers welcome », « OF links allowed »…) */
  promoAutoriseeExplicitement: boolean;
  /** Les règles du subreddit ont été récupérées (sinon : inconnu) */
  reglesConnues: boolean;
  /** Le formulaire n'accepte pas de texte (body_restriction_policy = notAllowed) */
  corpsInterdit: boolean;
  /** Une chaîne interdite dans le corps figure dans le CTA */
  corpsChaineInterdite: string;
  /** Emojis interdits (dans les commentaires ou le post) */
  emojisInterdits: boolean;
}

export function analyserRegles(sub: SubPourCta, cta = ''): AnalyseRegles {
  const regles = parseJson<RegleSub[]>(sub.rules, []);
  const posting = parseJson<Record<string, any>>(sub.postingRules, {});
  const reglesConnues = Array.isArray(regles);
  const liste = reglesConnues ? regles : [];

  let promoAutoriseeExplicitement = false;
  let promoInterdite = false;
  let promoInterditeCommentaires = false;
  let reglePromo = '';
  let emojisInterdits = false;

  for (const r of liste) {
    const t = texteRegle(r);
    if (/emoji/.test(t) && /\b(no|not|don'?t|pas|interdit)/.test(t)) emojisInterdits = true;
    if (MOTIFS_PROMO.some(m => m.test(t))) {
      // Règle uniquement permissive : la promo est la bienvenue
      if (!MOTIF_INTERDICTION.test(t) && MOTIF_PERMISSION.test(t)) {
        promoAutoriseeExplicitement = true;
        continue;
      }
      // Interdiction, ou formulation ambiguë : prudence
      if (!promoInterdite) reglePromo = (r.title || r.short_name || '').trim();
      promoInterdite = true;
      if (MOTIF_COMMENTAIRES.test(t)) promoInterditeCommentaires = true;
    }
  }

  const corpsInterdit = posting.body_restriction_policy === 'notAllowed';
  const ctaMin = cta.toLowerCase();
  const interdites: string[] = Array.isArray(posting.body_blacklisted_strings) ? posting.body_blacklisted_strings : [];
  const domaines: string[] = Array.isArray(posting.domain_blacklist) ? posting.domain_blacklist : [];
  let corpsChaineInterdite = interdites.find(s => s && ctaMin.includes(String(s).toLowerCase())) || '';
  if (!corpsChaineInterdite) {
    corpsChaineInterdite = domaines.find(d => d && /t\.me|telegram/i.test(d) && ctaMin.includes(String(d).toLowerCase())) || '';
  }

  return {
    promoInterdite, promoInterditeCommentaires, reglePromo, promoAutoriseeExplicitement, reglesConnues,
    corpsInterdit, corpsChaineInterdite, emojisInterdits,
  };
}

// ─── Compatibilité promo (filtre des subreddits) ────────────────────

/**
 * - autorisee   : aucune règle contre la promo / les comptes → CTA dans le post
 * - commentaire : promo interdite dans le post (ou pas de texte possible) mais pas en commentaire
 * - interdite   : les règles interdisent la promo partout (commentaires compris)
 * - inconnue    : règles pas encore récupérées
 */
export type NiveauPromo = 'autorisee' | 'commentaire' | 'interdite' | 'inconnue';

/** Filtre : indifférent, CTA possible (post ou commentaire), CTA dans le post */
export type FiltrePromo = 'all' | 'cta' | 'body';

export const FILTRES_PROMO: { value: FiltrePromo; label: string }[] = [
  { value: 'all', label: 'Indifférent' },
  { value: 'cta', label: 'CTA / liens autorisés (post ou commentaire)' },
  { value: 'body', label: 'CTA / liens autorisés dans le post' },
];

export const NIVEAUX_PROMO: Record<NiveauPromo, { label: string; court: string }> = {
  autorisee: { label: 'Promo / liens vers d\'autres comptes autorisés dans le post', court: 'Promo OK' },
  commentaire: { label: 'Promo interdite dans le post, possible en commentaire', court: 'Promo en commentaire' },
  interdite: { label: 'Promo interdite partout (post et commentaires)', court: 'Promo interdite' },
  inconnue: { label: 'Règles pas encore vérifiées', court: 'Règles inconnues' },
};

export interface EvaluationPromo {
  niveau: NiveauPromo;
  /** Une règle accueille explicitement la promo */
  explicite: boolean;
  raison: string;
}

export function evaluerPromo(sub: SubPourCta): EvaluationPromo {
  const a = analyserRegles(sub);
  if (!a.reglesConnues) return { niveau: 'inconnue', explicite: false, raison: NIVEAUX_PROMO.inconnue.label };
  if (a.promoInterditeCommentaires) {
    return { niveau: 'interdite', explicite: false, raison: `Règle « ${a.reglePromo} » : promo interdite partout` };
  }
  if (a.promoInterdite) {
    return { niveau: 'commentaire', explicite: false, raison: `Règle « ${a.reglePromo} » : promo interdite dans le post` };
  }
  if (a.corpsInterdit) {
    return { niveau: 'commentaire', explicite: a.promoAutoriseeExplicitement, raison: 'Pas de texte possible dans le post : CTA en commentaire' };
  }
  return {
    niveau: 'autorisee',
    explicite: a.promoAutoriseeExplicitement,
    raison: a.promoAutoriseeExplicitement ? 'Les règles accueillent explicitement la promo' : 'Aucune règle contre la promo ou les liens vers d\'autres comptes',
  };
}

/** Le subreddit passe-t-il le filtre ? (« inconnue » ne passe que le filtre « all ») */
export function passeFiltrePromo(niveau: NiveauPromo, filtre: FiltrePromo | string): boolean {
  if (filtre === 'body') return niveau === 'autorisee';
  if (filtre === 'cta') return niveau === 'autorisee' || niveau === 'commentaire';
  return true;
}

export interface DecisionCta {
  placement: CtaPlacement;
  /** Explication lisible (affichée dans l'interface et les logs) */
  raison: string;
  /** Les règles semblent interdire la promo même en commentaire */
  risque: boolean;
  /** Retirer les emojis du CTA pour ce subreddit */
  sansEmojis: boolean;
}

/**
 * Où placer le CTA sur ce subreddit.
 * - auto : dans le corps du post par défaut (y compris quand les posts lien sont interdits) ;
 *   en commentaire si les règles interdisent la promo / les comptes dans les posts,
 *   si le corps de texte est interdit, ou si le CTA contient une chaîne interdite.
 * - body / comment / none : forcé par la campagne (body retombe en commentaire
 *   si le subreddit n'accepte pas de texte).
 */
export function deciderPlacementCta(sub: SubPourCta, mode: CtaMode | string = 'auto', cta = ''): DecisionCta {
  const a = analyserRegles(sub, cta);
  const sansEmojis = a.emojisInterdits;
  const risque = a.promoInterditeCommentaires;

  if (mode === 'none') return { placement: 'none', raison: 'CTA désactivé pour cette campagne', risque: false, sansEmojis };

  if (mode === 'comment') return { placement: 'comment', raison: 'Forcé en commentaire par la campagne', risque, sansEmojis };

  if (mode === 'body') {
    if (a.corpsInterdit) return { placement: 'comment', raison: 'Corps de texte interdit sur ce subreddit → commentaire', risque, sansEmojis };
    return { placement: 'body', raison: 'Forcé dans le corps par la campagne', risque: a.promoInterdite, sansEmojis };
  }

  if (a.promoInterdite) {
    return {
      placement: 'comment',
      raison: `Règle « ${a.reglePromo || 'auto-promotion'} » : promo / comptes interdits dans les posts → commentaire`,
      risque,
      sansEmojis,
    };
  }
  if (a.corpsInterdit) return { placement: 'comment', raison: 'Corps de texte interdit sur ce subreddit → commentaire', risque: false, sansEmojis };
  if (a.corpsChaineInterdite) {
    return { placement: 'comment', raison: `« ${a.corpsChaineInterdite} » interdit dans le corps → commentaire`, risque: false, sansEmojis };
  }
  const raison = sub.postType === 'self'
    ? 'Posts lien interdits → CTA dans le corps du texte'
    : 'Aucune règle contre la promo → CTA dans le corps du post';
  return { placement: 'body', raison, risque: false, sansEmojis };
}

/** Texte du corps une fois le CTA ajouté. */
export function ajouterCtaAuCorps(contenu: string, cta: string): string {
  const c = (contenu || '').trimEnd();
  return c ? `${c}\n\n${cta}` : cta;
}
