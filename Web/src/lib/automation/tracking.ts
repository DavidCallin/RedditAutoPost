import { subredditARisque } from '@/lib/garde-fous';
import type { Page } from 'puppeteer-core';
import { prisma } from '@/lib/db';
import {
  fetchSubredditRules, updateSubredditRules, searchSubreddits, fetchReglesPromo, redditJson,
  RedditError, ERREURS_SYSTEMIQUES, estErreurSubreddit,
} from './subreddit-rules';
import { evaluerPromo, passeFiltrePromo, type FiltrePromo, type NiveauPromo } from '@/lib/cta';

export const trackingSubredditSelect = {
  id: true, name: true, subscribers: true,
  postType: true, rules: true, postingRules: true,
  flairRequired: true, titleRequired: true, titleBlacklist: true,
  isAccessible: true, isNsfw: true, lastRulesCheck: true,
};

export type TrackStatus = 'created' | 'reactivated' | 'already' | 'not_found' | 'limited' | 'blocked' | 'error';

/** Statut de suivi correspondant à une erreur Reddit */
export function statutErreur(e: unknown): TrackStatus {
  if (!(e instanceof RedditError)) return 'error';
  if (e.code === 'rate_limited') return 'limited';
  if (e.code === 'not_found' || e.code === 'private') return 'not_found';
  if (e.code === 'server' || e.code === 'network') return 'error';
  return 'blocked';
}

/**
 * Récupère les règles d'un subreddit, l'enregistre et le suit pour l'utilisateur.
 * La page doit être ouverte sur un domaine reddit.com (les fetch sont relatifs).
 */
export async function trackSubreddit(page: Page, userId: string, rawName: string) {
  const name = rawName.replace(/^r\//, '').trim().toLowerCase();
  let info;
  try {
    info = await fetchSubredditRules(page, name);
  } catch (e) {
    // Reddit a refusé la requête : rien n'est enregistré (pas de règles vides)
    return { status: statutErreur(e), watch: null, error: e instanceof Error ? e.message : String(e) };
  }
  if (!info) return { status: 'not_found' as TrackStatus, watch: null, error: 'Subreddit introuvable, privé ou banni' };

  let subreddit = await prisma.subreddit.findUnique({ where: { name: info.name.toLowerCase() } });
  if (!subreddit) {
    subreddit = await prisma.subreddit.create({ data: { name: info.name.toLowerCase() } });
  }
  await updateSubredditRules(subreddit.id, info);

  const existing = await prisma.subredditWatch.findUnique({
    where: { subredditId_userId: { subredditId: subreddit.id, userId } },
    include: { subreddit: { select: trackingSubredditSelect } },
  });

  if (existing?.active) return { status: 'already' as TrackStatus, watch: existing };

  if (existing) {
    const watch = await prisma.subredditWatch.update({
      where: { id: existing.id },
      data: { active: true },
      include: { subreddit: { select: trackingSubredditSelect } },
    });
    return { status: 'reactivated' as TrackStatus, watch };
  }

  const watch = await prisma.subredditWatch.create({
    data: { subredditId: subreddit.id, userId },
    include: { subreddit: { select: trackingSubredditSelect } },
  });
  return { status: 'created' as TrackStatus, watch };
}

export type NsfwFilter = 'all' | 'nsfw' | 'sfw';

export interface SubredditCandidate {
  name: string;
  subscribers: number;
  isNsfw: boolean;
  description: string;
  postsLast24h: number;
  /** Activité non mesurée (requête refusée) */
  activiteInconnue?: boolean;
  /** Compatibilité promo / CTA (si les règles ont été vérifiées) */
  promo?: NiveauPromo;
  promoRaison?: string;
}

/** Découpe « redhead, ginger\nbangs » en mots-clés uniques (10 max). */
export function parseKeywords(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,;\n]/)) {
    const kw = part.trim();
    if (kw.length < 2 || seen.has(kw.toLowerCase())) continue;
    seen.add(kw.toLowerCase());
    out.push(kw);
  }
  return out.slice(0, 10);
}

/** Nombre de posts publiés sur les dernières 24h (plafonné à 100 par l'API Reddit). */
async function countPostsLast24h(page: Page, subredditName: string): Promise<number> {
  const data = await redditJson(page, `/r/${subredditName}/new.json?limit=100`);
  const limite = Date.now() / 1000 - 86400;
  return (data?.data?.children || []).filter((c: any) => (c?.data?.created_utc ?? 0) > limite).length;
}

/**
 * Coupe-circuit : une erreur systémique (limite, anti-bot, session, âge) arrête tout de suite ;
 * les autres erreurs (réseau, 403 isolé…) arrêtent après 3 échecs d'affilée.
 */
class CoupeCircuit {
  private echecs = 0;
  ok() { this.echecs = 0; }
  echec(e: unknown) {
    if (estErreurSubreddit(e)) return;
    if (e instanceof RedditError && ERREURS_SYSTEMIQUES.includes(e.code)) throw e;
    if (++this.echecs >= 3) throw e;
  }
}

/**
 * Cherche les subreddits liés aux mots-clés et retourne les `count` plus grands et plus actifs.
 * Avec un filtre promo, seuls les subreddits dont les règles acceptent la promo / les liens
 * vers d'autres comptes (Telegram, OnlyFans, MYM…) sont retenus.
 * Classement : rang par abonnés + rang par posts/24h (le plus petit total gagne),
 * égalité départagée par le nombre d'abonnés.
 */
export async function findTopSubreddits(
  page: Page,
  keywords: string[],
  count: number,
  nsfwFilter: NsfwFilter,
  promoFilter: FiltrePromo = 'all',
  listeNoire: string[] = [],
): Promise<{ top: SubredditCandidate[]; rejetes: SubredditCandidate[]; aRisque: Array<SubredditCandidate & { mot: string }> }> {
  const byName = new Map<string, SubredditCandidate>();
  const aRisque: Array<SubredditCandidate & { mot: string }> = [];
  const circuit = new CoupeCircuit();

  for (const kw of keywords) {
    // Une recherche refusée par Reddit arrête tout : RedditError remonte à l'appelant
    const results = await searchSubreddits(page, kw, 25);
    for (const r of results) {
      if (nsfwFilter === 'nsfw' && !r.isNsfw) continue;
      if (nsfwFilter === 'sfw' && r.isNsfw) continue;
      const key = r.name.toLowerCase();
      if (byName.has(key) || aRisque.some(x => x.name.toLowerCase() === key)) continue;
      // Subreddits à risque pour le compte (liste noire) : jamais proposés
      const mot = subredditARisque(r.name, listeNoire);
      if (mot) aRisque.push({ ...r, postsLast24h: 0, mot });
      else byName.set(key, { ...r, postsLast24h: 0 });
    }
    await new Promise(res => setTimeout(res, 1000));
  }

  const taillePool = Math.min(count * 3, 30);
  const parTaille = [...byName.values()].sort((a, b) => b.subscribers - a.subscribers);
  const rejetes: SubredditCandidate[] = [];
  let pool: SubredditCandidate[];

  if (promoFilter === 'all') {
    // On ne mesure l'activité que des plus gros candidats, pour limiter les requêtes
    pool = parTaille.slice(0, taillePool);
  } else {
    // Vérifie les règles des plus gros candidats jusqu'à en avoir assez de compatibles
    pool = [];
    for (const c of parTaille.slice(0, 60)) {
      if (pool.length >= taillePool) break;
      let regles: Awaited<ReturnType<typeof fetchReglesPromo>> = null;
      try {
        regles = await fetchReglesPromo(page, c.name);
        circuit.ok();
      } catch (e) {
        circuit.echec(e);
      }
      const ev = regles ? evaluerPromo(regles) : null;
      c.promo = ev?.niveau ?? 'inconnue';
      c.promoRaison = ev?.raison ?? 'Règles inaccessibles';
      if (passeFiltrePromo(c.promo, promoFilter)) pool.push(c);
      else rejetes.push(c);
      await new Promise(res => setTimeout(res, 800));
    }
  }

  for (const c of pool) {
    try {
      c.postsLast24h = await countPostsLast24h(page, c.name);
      circuit.ok();
    } catch (e) {
      circuit.echec(e);
      c.activiteInconnue = true;
    }
    await new Promise(res => setTimeout(res, 1000));
  }

  const score = new Map<string, number>();
  [...pool].sort((a, b) => b.subscribers - a.subscribers)
    .forEach((c, i) => score.set(c.name, i));
  [...pool].sort((a, b) => b.postsLast24h - a.postsLast24h)
    .forEach((c, i) => score.set(c.name, (score.get(c.name) ?? 0) + i));

  const top = pool
    .sort((a, b) => (score.get(a.name)! - score.get(b.name)!) || b.subscribers - a.subscribers)
    .slice(0, count);
  return { top, rejetes, aRisque };
}
