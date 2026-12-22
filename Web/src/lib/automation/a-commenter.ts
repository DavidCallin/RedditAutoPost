import type { Page } from 'puppeteer-core';
import { redditJson, RedditError, ERREURS_SYSTEMIQUES } from './subreddit-rules';
import { MAX_COMMENTAIRES, type PostACommenter, type TriPosts } from '@/lib/commenter';

export { MAX_SUBS_PAR_RECHERCHE, type PostACommenter, type TriPosts } from '@/lib/commenter';

/**
 * « À commenter » : propose des posts récents où un commentaire écrit à la main a des chances
 * d'être vu (peu de commentaires, post encore actif). L'app ne commente jamais elle-même.
 */

export interface OptionsSelection {
  /** Auteur à exclure (le compte lui-même) */
  auteurExclu?: string;
  /** Identifiants déjà proposés */
  deja?: Set<string>;
  maxAgeH: number;
  max: number;
  maintenant?: number;
}

/**
 * Filtre et classe les posts d'un listing Reddit : récents, ouverts aux commentaires,
 * avec peu de commentaires ; en tête, ceux qui ont déjà des votes mais peu de réponses.
 */
export function selectionnerPosts(children: any[], o: OptionsSelection): PostACommenter[] {
  const maintenant = o.maintenant ?? Date.now();
  const exclu = (o.auteurExclu || '').toLowerCase();
  const posts: PostACommenter[] = [];
  for (const c of children || []) {
    const d = c?.data;
    if (c?.kind !== 't3' || !d?.id) continue;
    if (d.stickied || d.locked || d.archived || d.promoted || d.removed_by_category || d.hidden) continue;
    if (!d.author || d.author === '[deleted]' || d.author.toLowerCase() === exclu) continue;
    if (o.deja?.has(d.id)) continue;
    const creeLe = (d.created_utc || 0) * 1000;
    if (!creeLe || maintenant - creeLe > o.maxAgeH * 3600_000) continue;
    if ((d.num_comments ?? 0) > MAX_COMMENTAIRES) continue;
    posts.push({
      id: d.id,
      subreddit: d.subreddit,
      titre: d.title || '',
      url: `https://www.reddit.com${d.permalink}`,
      auteur: d.author,
      score: d.score ?? 0,
      commentaires: d.num_comments ?? 0,
      creeLe,
      nsfw: d.over_18 === true,
      flair: d.link_flair_text || '',
    });
  }
  // Votes par commentaire : beaucoup de lecteurs, peu de réponses ; à égalité, le plus récent
  const interet = (p: PostACommenter) => (Math.max(p.score, 0) + 1) / (p.commentaires + 1);
  posts.sort((a, b) => interet(b) - interet(a) || b.creeLe - a.creeLe);
  return posts.slice(0, o.max);
}

export interface ResultatRecherche {
  posts: PostACommenter[];
  erreurs: Array<{ subreddit: string; message: string }>;
  /** Recherche arrêtée (Reddit bloque ou limite) */
  arret: string | null;
}

/**
 * Lit le listing de chaque subreddit (une requête chacun, page ouverte sur old.reddit.com).
 * Un blocage de Reddit arrête la recherche : on garde ce qui a déjà été trouvé.
 */
export async function postsACommenter(
  page: Page,
  subreddits: string[],
  opts: { tri: TriPosts; parSub: number; maxAgeH: number; auteurExclu: string; deja: Set<string> },
): Promise<ResultatRecherche> {
  const res: ResultatRecherche = { posts: [], erreurs: [], arret: null };
  for (const [i, sub] of subreddits.entries()) {
    if (i > 0) await new Promise(r => setTimeout(r, 1500));
    try {
      const listing = await redditJson(page, `/r/${encodeURIComponent(sub)}/${opts.tri}.json?limit=25&raw_json=1`);
      res.posts.push(...selectionnerPosts(listing?.data?.children ?? [], {
        auteurExclu: opts.auteurExclu, deja: opts.deja, maxAgeH: opts.maxAgeH, max: opts.parSub,
      }));
    } catch (e) {
      const message = e instanceof RedditError ? e.resume : String(e);
      res.erreurs.push({ subreddit: sub, message });
      if (e instanceof RedditError && ERREURS_SYSTEMIQUES.includes(e.code)) {
        res.arret = message;
        break;
      }
    }
  }
  return res;
}
