/** « À commenter » : éléments partagés entre l'interface et le serveur (sans dépendance serveur) */

export type TriPosts = 'hot' | 'rising' | 'new';
export const TRIS_POSTS: Array<{ value: TriPosts; label: string }> = [
  { value: 'hot', label: 'Populaires' },
  { value: 'rising', label: 'En hausse' },
  { value: 'new', label: 'Nouveaux' },
];

export const MAX_SUBS_PAR_RECHERCHE = 5;
/** Au-delà, un commentaire de plus passe inaperçu */
export const MAX_COMMENTAIRES = 40;

export interface PostACommenter {
  id: string;
  subreddit: string;
  titre: string;
  url: string;
  auteur: string;
  score: number;
  commentaires: number;
  /** Date de création (ms) */
  creeLe: number;
  nsfw: boolean;
  flair: string;
}

/** Message prêt à envoyer (Telegram, WhatsApp…) avec les posts choisis */
export function messagePourEnvoi(posts: Array<Pick<PostACommenter, 'subreddit' | 'titre' | 'url'>>, date = new Date()): string {
  const lignes = posts.map((p, i) => `${i + 1}. r/${p.subreddit} — ${p.titre}\n${p.url}`);
  const jour = date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  return `Posts à commenter (${jour}) :\n\n${lignes.join('\n\n')}`;
}
