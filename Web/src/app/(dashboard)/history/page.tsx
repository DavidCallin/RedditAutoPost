import Link from 'next/link';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { auth } from '@/lib/auth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ImportCommentaires } from '@/components/ImportCommentaires';
import {
  chargerActivites, bilanActivites, filtresDepuisParams, estManager, TYPES_ACTIVITE, PERIODES, FUSEAU,
  type Activite, type ParamsActivite, type TypeActivite,
} from '@/lib/activite';
import {
  Send, MessageSquare, Megaphone, Link2, UserCircle, AlertTriangle, ExternalLink, FileDown, Filter,
} from 'lucide-react';

const ICONES: Record<TypeActivite, typeof Send> = {
  publication: Send,
  commentaire: MessageSquare,
  campagne: Megaphone,
  'a-commenter': Link2,
  compte: UserCircle,
  erreur: AlertTriangle,
};
const LIBELLES = Object.fromEntries(TYPES_ACTIVITE.map(t => [t.value, t.label])) as Record<TypeActivite, string>;
const ETATS: Record<Activite['etat'], { label: string; variant: 'success' | 'destructive' | 'warning' | 'secondary' }> = {
  ok: { label: 'Fait', variant: 'success' },
  echec: { label: 'Échec', variant: 'destructive' },
  alerte: { label: 'À surveiller', variant: 'warning' },
  info: { label: 'Info', variant: 'secondary' },
};

const selectClasse = 'flex h-9 rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

const formatJour = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, weekday: 'long', day: 'numeric', month: 'long' });
const formatCleJour = new Intl.DateTimeFormat('fr-CA', { timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit' });
const formatHeure = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' });

export default async function HistoryPage({ searchParams }: { searchParams: Promise<ParamsActivite> }) {
  const session = await auth();
  if (!session?.user) redirect('/login');
  const params = await searchParams;
  const manager = estManager(session.user.role);
  const filtres = filtresDepuisParams(params, session.user);

  const [activites, utilisateurs, comptes] = await Promise.all([
    chargerActivites(filtres),
    manager
      ? prisma.user.findMany({ where: { active: true }, select: { id: true, name: true, email: true }, orderBy: { name: 'asc' } })
      : Promise.resolve([]),
    prisma.redditAccount.findMany({
      where: manager ? (params.utilisateur ? { userId: params.utilisateur } : {}) : { userId: session.user.id },
      select: { id: true, username: true },
      orderBy: { username: 'asc' },
    }),
  ]);
  const bilan = bilanActivites(activites);
  const plusieursUtilisateurs = manager && !params.utilisateur && new Set(activites.map(a => a.utilisateur)).size > 1;

  // Regroupement par jour (heure de Paris)
  const jours: Array<{ cle: string; libelle: string; activites: Activite[] }> = [];
  for (const a of activites) {
    const cle = formatCleJour.format(a.date);
    let jour = jours[jours.length - 1];
    if (!jour || jour.cle !== cle) {
      jour = { cle, libelle: formatJour.format(a.date), activites: [] };
      jours.push(jour);
    }
    jour.activites.push(a);
  }

  const requete = new URLSearchParams(Object.entries(params).filter(([, v]) => typeof v === 'string' && v) as [string, string][]);
  const periode = PERIODES.find(p => p.jours === filtres.jours)!;

  const tuiles = [
    { label: 'Publications réussies', valeur: bilan.publiees, icone: Send },
    { label: 'Commentaires', valeur: bilan.commentaires, icone: MessageSquare },
    { label: 'Campagnes lancées', valeur: bilan.campagnesLancees, icone: Megaphone },
    { label: 'Posts envoyés à commenter', valeur: bilan.aCommenter, icone: Link2 },
    { label: 'Échecs', valeur: bilan.echecs, icone: AlertTriangle },
  ];

  return (
    <div className="space-y-6 w-full">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Historique d&apos;activité</h2>
          <p className="text-muted-foreground">
            {periode.label} · {manager && !params.utilisateur ? 'toute l\'équipe' : 'votre activité'} · heure de Paris
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <a href={`/api/activite/export?${requete.toString()}`}>
            <FileDown className="h-4 w-4 mr-2" />
            Exporter (CSV)
          </a>
        </Button>
      </div>

      {/* Filtres */}
      <form method="get" className="flex flex-wrap items-center gap-2">
        <select name="periode" defaultValue={periode.value} className={selectClasse} aria-label="Période">
          {PERIODES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        <select name="type" defaultValue={params.type || ''} className={selectClasse} aria-label="Type d'activité">
          <option value="">Toutes les activités</option>
          {TYPES_ACTIVITE.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        {manager && (
          <select name="utilisateur" defaultValue={params.utilisateur || ''} className={selectClasse} aria-label="Utilisateur">
            <option value="">Toute l&apos;équipe</option>
            {utilisateurs.map(u => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
          </select>
        )}
        <select name="compte" defaultValue={params.compte || ''} className={selectClasse} aria-label="Compte Reddit">
          <option value="">Tous les comptes</option>
          {comptes.map(c => <option key={c.id} value={c.id}>u/{c.username}</option>)}
        </select>
        <Button type="submit" size="sm" variant="secondary">
          <Filter className="h-4 w-4 mr-2" />
          Filtrer
        </Button>
        {requete.size > 0 && (
          <Link href="/history" className="text-sm text-muted-foreground hover:underline">Réinitialiser</Link>
        )}
      </form>

      {/* Bilan de la période */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {tuiles.map(t => (
          <Card key={t.label}>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <t.icone className="h-3.5 w-3.5" />
                {t.label}
              </div>
              <p className="text-2xl font-bold mt-1 tabular-nums">{t.valeur}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Commentaires écrits avec les comptes */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Commentaires écrits avec les comptes</CardTitle>
          <p className="text-sm text-muted-foreground">
            Relus sur le profil Reddit du compte (lecture seule) : les commentaires écrits à la main, et les CTA postés par l&apos;app sous ses publications.
          </p>
        </CardHeader>
        <CardContent>
          <ImportCommentaires comptes={comptes} compteParDefaut={params.compte} />
        </CardContent>
      </Card>

      {/* Fil d'activité */}
      {jours.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            Aucune activité sur cette période.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {jours.map(jour => (
            <section key={jour.cle} className="space-y-2">
              <h3 className="text-sm font-semibold text-muted-foreground first-letter:uppercase">
                {jour.libelle} <span className="font-normal">· {jour.activites.length} action{jour.activites.length > 1 ? 's' : ''}</span>
              </h3>
              <div className="rounded-lg border divide-y">
                {jour.activites.map(a => {
                  const Icone = ICONES[a.type];
                  const etat = ETATS[a.etat];
                  const externe = a.lien.startsWith('http');
                  return (
                    <div key={a.id} className="flex items-start gap-3 p-3 text-sm">
                      <span className="w-12 shrink-0 text-xs text-muted-foreground tabular-nums pt-0.5">{formatHeure.format(a.date)}</span>
                      <Icone className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" aria-label={LIBELLES[a.type]} />
                      <div className="flex-1 min-w-0">
                        <p className="font-medium break-words">{a.titre}</p>
                        {a.detail && <p className="text-xs text-muted-foreground break-words mt-0.5">{a.detail}</p>}
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {[a.compte && `u/${a.compte}`, plusieursUtilisateurs && a.utilisateur].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <Badge variant={etat.variant} className="shrink-0">{etat.label}</Badge>
                      {a.lien ? (
                        externe ? (
                          <a href={a.lien} target="_blank" rel="noopener noreferrer" className="shrink-0 p-1 text-muted-foreground hover:text-foreground" title="Voir sur Reddit">
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        ) : (
                          <Link href={a.lien} className="shrink-0 p-1 text-muted-foreground hover:text-foreground" title="Ouvrir">
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        )
                      ) : (
                        <span className="w-6 shrink-0" />
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
