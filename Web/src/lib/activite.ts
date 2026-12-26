import { prisma } from '@/lib/db';

/**
 * Historique d'activité : ce qui a été fait (publications, commentaires, campagnes, « À commenter »,
 * comptes, erreurs), reconstitué à partir des tables existantes, pour un manager.
 */

export type TypeActivite = 'publication' | 'commentaire' | 'campagne' | 'a-commenter' | 'compte' | 'erreur';
export type EtatActivite = 'ok' | 'echec' | 'alerte' | 'info';

export const TYPES_ACTIVITE: Array<{ value: TypeActivite; label: string }> = [
  { value: 'publication', label: 'Publications' },
  { value: 'commentaire', label: 'Commentaires' },
  { value: 'campagne', label: 'Campagnes' },
  { value: 'a-commenter', label: 'À commenter' },
  { value: 'compte', label: 'Comptes' },
  { value: 'erreur', label: 'Erreurs' },
];

export const PERIODES: Array<{ value: string; label: string; jours: number }> = [
  { value: '1', label: '24 dernières heures', jours: 1 },
  { value: '3', label: '3 derniers jours', jours: 3 },
  { value: '7', label: '7 derniers jours', jours: 7 },
  { value: '30', label: '30 derniers jours', jours: 30 },
];

export interface Activite {
  id: string;
  type: TypeActivite;
  /** Nature précise : statut de la publication, du post à commenter, évènement du journal… */
  cle: string;
  etat: EtatActivite;
  date: Date;
  titre: string;
  detail: string;
  lien: string;
  compte: string;
  utilisateur: string;
}

export interface FiltresActivite {
  /** null = tous les utilisateurs (manager) */
  userIds: string[] | null;
  depuis: Date;
  types: TypeActivite[];
  accountId?: string;
  max?: number;
}

/** Les admins voient l'activité de toute l'équipe */
export function estManager(role: string | undefined): boolean {
  return role === 'admin' || role === 'superadmin';
}

const PAR_SOURCE = 500;
/** Erreurs déjà visibles ailleurs : publications échouées, rapport de campagne arrêtée */
const ERREURS_DEJA_VISIBLES = ['publish:failed', 'publication:failed', 'campaign:error'];
const EVENEMENTS_COMPTE = ['account:paused', 'account:resumed', 'account:blocked'];
const EVENEMENTS_CAMPAGNE = ['campaign:start', 'schedule:created', 'schedule:triggered', 'schedule:cancelled'];

const court = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const nomUtilisateur = (u: { name: string | null; email: string } | null | undefined) => u?.name || u?.email || '';

export async function chargerActivites(f: FiltresActivite): Promise<Activite[]> {
  const voir = (t: TypeActivite) => f.types.includes(t);
  const depuis = { gte: f.depuis };
  const parUser = f.userIds ? { in: f.userIds } : undefined;
  const parCompte = f.accountId || undefined;
  const activites: Activite[] = [];

  const [publications, commentaires, campagnes, rapports, cibles, comptes, logs, idsPublies] = await Promise.all([
    voir('publication')
      ? prisma.publication.findMany({
          where: {
            executedAt: depuis,
            status: { in: ['published', 'failed', 'skipped'] },
            campaign: { userId: parUser },
            accountId: parCompte,
          },
          include: {
            subreddit: { select: { name: true } },
            account: { select: { username: true } },
            campaign: { select: { name: true, mode: true, user: { select: { name: true, email: true } } } },
          },
          orderBy: { executedAt: 'desc' },
          take: PAR_SOURCE,
        })
      : [],
    voir('commentaire')
      ? prisma.redditComment.findMany({
          where: { postedAt: depuis, account: { userId: parUser }, accountId: parCompte },
          include: { account: { select: { username: true, user: { select: { name: true, email: true } } } } },
          orderBy: { postedAt: 'desc' },
          take: PAR_SOURCE,
        })
      : [],
    voir('campagne')
      ? prisma.campaign.findMany({
          where: { createdAt: depuis, userId: parUser, mode: { not: 'quick' }, accountId: parCompte },
          include: { account: { select: { username: true } }, user: { select: { name: true, email: true } } },
          orderBy: { createdAt: 'desc' },
          take: PAR_SOURCE,
        })
      : [],
    voir('campagne')
      ? prisma.report.findMany({
          where: { createdAt: depuis, campaign: { userId: parUser, accountId: parCompte } },
          include: {
            campaign: {
              select: { name: true, account: { select: { username: true } }, user: { select: { name: true, email: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: PAR_SOURCE,
        })
      : [],
    voir('a-commenter') && !parCompte
      ? prisma.commentTarget.findMany({
          where: { updatedAt: depuis, userId: parUser },
          orderBy: { updatedAt: 'desc' },
          take: PAR_SOURCE,
        })
      : [],
    voir('compte')
      ? prisma.redditAccount.findMany({
          where: { createdAt: depuis, userId: parUser, id: parCompte },
          include: { user: { select: { name: true, email: true } } },
        })
      : [],
    voir('campagne') || voir('compte') || voir('erreur')
      ? prisma.executionLog.findMany({
          where: {
            createdAt: depuis,
            ...(f.userIds ? { OR: [{ userId: parUser }, { campaign: { userId: parUser } }] } : {}),
            ...(parCompte ? { campaign: { accountId: parCompte } } : {}),
            AND: [
              {
                OR: [
                  ...(voir('erreur') ? [{ level: 'error', event: { notIn: ERREURS_DEJA_VISIBLES } }] : []),
                  ...(voir('compte') ? [{ event: { in: EVENEMENTS_COMPTE } }] : []),
                  ...(voir('campagne') ? [{ event: { in: EVENEMENTS_CAMPAGNE } }] : []),
                ],
              },
            ],
          },
          include: {
            campaign: { select: { name: true, account: { select: { username: true } } } },
            user: { select: { name: true, email: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: PAR_SOURCE,
        })
      : [],
    // Posts publiés par l'app : un commentaire dessous est le CTA de la publication
    voir('commentaire')
      ? prisma.publication.findMany({
          where: { status: 'published', publishedUrl: { not: '' }, executedAt: { gte: new Date(f.depuis.getTime() - 7 * 24 * 3600_000) } },
          select: { publishedUrl: true },
        })
      : [],
  ]);

  // Utilisateurs des posts « À commenter » (la table ne porte que l'identifiant)
  const usersCibles = cibles.length
    ? new Map(
        (await prisma.user.findMany({
          where: { id: { in: [...new Set(cibles.map(c => c.userId))] } },
          select: { id: true, name: true, email: true },
        })).map(u => [u.id, nomUtilisateur(u)]),
      )
    : new Map<string, string>();

  for (const p of publications) {
    const sub = `r/${p.subreddit.name}`;
    const retire = p.postState.startsWith('removed');
    const campagne = p.campaign.mode === 'quick' ? 'Publication rapide' : `Campagne « ${p.campaign.name} »`;
    const titre = p.status === 'published'
      ? retire ? `Publication sur ${sub}, retirée depuis par Reddit` : `Publication sur ${sub}`
      : p.status === 'failed' ? `Échec de publication sur ${sub}` : `Publication ignorée sur ${sub}`;
    activites.push({
      id: `pub-${p.id}`,
      type: 'publication',
      cle: p.status,
      etat: p.status === 'published' ? (retire ? 'alerte' : 'ok') : p.status === 'failed' ? 'echec' : 'info',
      date: p.executedAt!,
      titre,
      detail: [p.title && `« ${court(p.title, 120)} »`, campagne, p.status !== 'published' && p.error && court(p.error)].filter(Boolean).join(' · '),
      lien: p.publishedUrl,
      compte: p.account.username,
      utilisateur: nomUtilisateur(p.campaign.user),
    });
  }

  const postsPublies = new Set(idsPublies.map(p => idPostReddit(p.publishedUrl)).filter(Boolean));
  for (const c of commentaires) {
    const cta = postsPublies.has(c.postId);
    const etat = c.state === 'removed' ? 'alerte' : 'ok';
    activites.push({
      id: `com-${c.id}`,
      type: 'commentaire',
      cle: cta ? 'cta' : 'commentaire',
      etat,
      date: c.postedAt,
      titre: `${cta ? 'Commentaire (CTA) sous sa publication' : 'Commentaire'} sur r/${c.subreddit}${c.state === 'removed' ? ', retiré' : c.state === 'deleted' ? ', supprimé' : ''}`,
      detail: [c.body && c.state === 'live' && `« ${court(c.body, 140)} »`, c.postTitle && `sous « ${court(c.postTitle, 90)} »`, `${c.score} point${Math.abs(c.score) > 1 ? 's' : ''}`]
        .filter(Boolean).join(' · '),
      lien: c.permalink,
      compte: c.account.username,
      utilisateur: nomUtilisateur(c.account.user),
    });
  }

  for (const c of campagnes) {
    activites.push({
      id: `camp-${c.id}`,
      type: 'campagne',
      cle: 'campaign:created',
      etat: 'info',
      date: c.createdAt,
      titre: `Campagne créée : « ${c.name} »`,
      detail: c.deletedAt ? 'supprimée depuis' : '',
      lien: c.deletedAt ? '' : `/campaigns/${c.id}`,
      compte: c.account?.username || '',
      utilisateur: nomUtilisateur(c.user),
    });
  }

  for (const r of rapports) {
    activites.push({
      id: `rap-${r.id}`,
      type: 'campagne',
      cle: 'campaign:report',
      etat: r.error ? 'echec' : r.totalFailed > 0 ? 'alerte' : 'ok',
      date: r.createdAt,
      titre: r.error ? `Campagne arrêtée sur une erreur : « ${r.campaign.name} »` : `Campagne terminée : « ${r.campaign.name} »`,
      detail: r.error
        ? court(r.error)
        : `${r.totalSucceeded} publiée${r.totalSucceeded > 1 ? 's' : ''}, ${r.totalFailed} échec${r.totalFailed > 1 ? 's' : ''}, ${r.totalSkipped} ignorée${r.totalSkipped > 1 ? 's' : ''}`,
      lien: `/campaigns/${r.campaignId}`,
      compte: r.campaign.account?.username || '',
      utilisateur: nomUtilisateur(r.campaign.user),
    });
  }

  const libellesCibles: Record<string, string> = { envoye: 'Post envoyé à commenter', commente: 'Post commenté', ignore: 'Post ignoré' };
  for (const c of cibles) {
    activites.push({
      id: `cib-${c.id}`,
      type: 'a-commenter',
      cle: c.status,
      etat: c.status === 'commente' ? 'ok' : 'info',
      date: c.updatedAt,
      titre: `${libellesCibles[c.status] || c.status} : r/${c.subreddit}`,
      detail: `« ${court(c.title, 120)} »`,
      lien: c.url,
      compte: '',
      utilisateur: usersCibles.get(c.userId) || '',
    });
  }

  for (const a of comptes) {
    activites.push({
      id: `cpt-${a.id}`,
      type: 'compte',
      cle: 'account:created',
      etat: 'info',
      date: a.createdAt,
      titre: `Compte ajouté : u/${a.username}`,
      detail: '',
      lien: '',
      compte: a.username,
      utilisateur: nomUtilisateur(a.user),
    });
  }

  for (const l of logs) {
    const type: TypeActivite = EVENEMENTS_COMPTE.includes(l.event) ? 'compte' : EVENEMENTS_CAMPAGNE.includes(l.event) ? 'campagne' : 'erreur';
    activites.push({
      id: `log-${l.id}`,
      type,
      cle: l.event,
      etat: l.level === 'error' ? 'echec' : l.event === 'account:paused' || l.event === 'account:blocked' ? 'alerte' : 'info',
      date: l.createdAt,
      titre: titreLog(l.event, l.campaign?.name),
      detail: court(l.message, 220),
      lien: l.campaignId ? `/campaigns/${l.campaignId}` : '',
      compte: l.campaign?.account?.username || compteDansMessage(l.message),
      utilisateur: nomUtilisateur(l.user),
    });
  }

  activites.sort((a, b) => b.date.getTime() - a.date.getTime());
  return activites.slice(0, f.max ?? 1000);
}

function titreLog(event: string, campagne?: string): string {
  const c = campagne ? ` « ${campagne} »` : '';
  switch (event) {
    case 'campaign:start': return `Campagne lancée :${c}`;
    case 'schedule:created': return `Campagne programmée :${c}`;
    case 'schedule:triggered': return `Programmation déclenchée :${c}`;
    case 'schedule:cancelled': return `Programmation annulée :${c}`;
    case 'account:paused': return 'Compte mis en pause automatiquement';
    case 'account:resumed': return 'Compte repris';
    case 'account:blocked': return `Compte bloqué pour la publication${c ? ` (campagne${c})` : ''}`;
    case 'campaign:error': return `Erreur de campagne${c}`;
    case 'publish:error': return 'Erreur de publication';
    case 'schedule:error': return `Erreur de programmation${c}`;
    case 'tracking:reddit-error': return 'Tracking bloqué par Reddit';
    default: return `Erreur${c}`;
  }
}

function compteDansMessage(message: string): string {
  return message.match(/u\/([A-Za-z0-9_-]{3,20})/)?.[1] || '';
}

/** Identifiant du post dans une URL Reddit (…/comments/<id>/…) */
export function idPostReddit(url: string): string {
  return url.match(/\/comments\/([a-z0-9]+)/i)?.[1] || '';
}

export interface Bilan {
  publiees: number;
  commentaires: number;
  campagnesLancees: number;
  /** Posts de « À commenter » envoyés ou commentés */
  aCommenter: number;
  echecs: number;
}

export function bilanActivites(activites: Activite[]): Bilan {
  const b: Bilan = { publiees: 0, commentaires: 0, campagnesLancees: 0, aCommenter: 0, echecs: 0 };
  for (const a of activites) {
    if (a.type === 'publication' && a.cle === 'published') b.publiees++;
    else if (a.type === 'commentaire') b.commentaires++;
    else if (a.cle === 'campaign:start') b.campagnesLancees++;
    else if (a.type === 'a-commenter' && a.cle !== 'ignore') b.aCommenter++;
    if (a.etat === 'echec') b.echecs++;
  }
  return b;
}

export interface ParamsActivite {
  periode?: string;
  type?: string;
  utilisateur?: string;
  compte?: string;
}

/**
 * Filtres à partir de l'URL. Un utilisateur ne voit que sa propre activité ;
 * un manager voit toute l'équipe ou un utilisateur choisi.
 */
export function filtresDepuisParams(p: ParamsActivite, user: { id: string; role: string }): FiltresActivite & { jours: number } {
  const periode = PERIODES.find(x => x.value === p.periode) ?? PERIODES[1];
  const type = TYPES_ACTIVITE.find(t => t.value === p.type)?.value;
  const manager = estManager(user.role);
  const userIds = manager ? (p.utilisateur ? [p.utilisateur] : null) : [user.id];
  return {
    userIds,
    depuis: new Date(Date.now() - periode.jours * 24 * 3600_000),
    jours: periode.jours,
    types: type ? [type] : TYPES_ACTIVITE.map(t => t.value),
    accountId: p.compte || undefined,
  };
}

/** Heure de Paris : l'équipe travaille en France, le serveur est en UTC */
export const FUSEAU = 'Europe/Paris';
