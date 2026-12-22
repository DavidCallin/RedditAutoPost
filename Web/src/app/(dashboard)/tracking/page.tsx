'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Radar, Users, TrendingUp, Clock, Trash2, Plus, Eye, ArrowUp,
  Search, Shield, FileText, AlertTriangle, Loader2, CheckCircle2, Zap,
} from 'lucide-react';
import { evaluerPromo, FILTRES_PROMO, type FiltrePromo, type NiveauPromo } from '@/lib/cta';
import { PromoBadge } from '@/components/PromoBadge';

interface Snapshot {
  id: string;
  subscribers: number;
  activeUsers: number;
  postsLast24h: number;
  avgScore: number;
  avgComments: number;
  topPostingHours: string;
  checkedAt: string;
}

interface SubredditInfo {
  id: string;
  name: string;
  subscribers: number | null;
  postType: string;
  rules: string;
  postingRules: string;
  flairRequired: boolean;
  titleRequired: string;
  titleBlacklist: string;
  isAccessible: boolean;
  isNsfw: boolean;
  lastRulesCheck: string | null;
}

interface Watch {
  id: string;
  subreddit: SubredditInfo;
  snapshots: Snapshot[];
  createdAt: string;
}

interface SearchResult {
  name: string;
  subscribers: number;
  isNsfw: boolean;
  description: string;
  alreadyTracked: boolean;
  /** Mot-clé de la liste noire contenu dans le nom (subreddit à risque) */
  risque?: string | null;
}

/** Détail d'une erreur Reddit renvoyé par l'API (voir RedditError.versJson) */
interface DetailErreur {
  error: string;
  resume?: string;
  requete?: string;
  reponse?: string;
  conseil?: string;
}

/** Erreur lisible : ce qui s'est passé, la réponse de Reddit, quoi faire */
function ErreurReddit({ erreur }: { erreur: DetailErreur | null }) {
  if (!erreur) return null;
  if (!erreur.conseil) return <p className="text-sm text-destructive">{erreur.error}</p>;
  return (
    <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" role="alert">
      <p className="flex items-start gap-2 font-medium text-destructive">
        <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
        <span>{erreur.error.startsWith('Recherche interrompue') ? 'Recherche interrompue : ' : ''}{erreur.resume}</span>
      </p>
      {erreur.reponse && (
        <p className="text-muted-foreground">
          Réponse de Reddit : <span className="italic">« {erreur.reponse} »</span>
        </p>
      )}
      <p><span className="font-medium">À faire :</span> {erreur.conseil}</p>
    </div>
  );
}

interface CompteReddit {
  id: string;
  username: string;
  status: string;
}

interface AutoResult {
  name: string;
  subscribers: number;
  isNsfw: boolean;
  postsLast24h: number;
  promo?: NiveauPromo;
  promoRaison?: string;
  activiteInconnue?: boolean;
  status: 'created' | 'reactivated' | 'already' | 'not_found' | 'limited' | 'blocked' | 'skipped' | 'error';
  error?: string;
}

const AUTO_STATUS: Record<AutoResult['status'], { label: string; variant: 'success' | 'secondary' | 'destructive' }> = {
  created: { label: 'Ajouté', variant: 'success' },
  reactivated: { label: 'Réactivé', variant: 'success' },
  already: { label: 'Déjà suivi', variant: 'secondary' },
  not_found: { label: 'Introuvable / privé', variant: 'destructive' },
  limited: { label: 'Limité par Reddit', variant: 'destructive' },
  blocked: { label: 'Bloqué par Reddit', variant: 'destructive' },
  skipped: { label: 'Non traité', variant: 'secondary' },
  error: { label: 'Erreur', variant: 'destructive' },
};

export default function TrackingPage() {
  const [watches, setWatches] = useState<Watch[]>([]);
  const [loading, setLoading] = useState(true);
  const [newSub, setNewSub] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<DetailErreur | null>(null);
  const [showSearch, setShowSearch] = useState(false);

  const [autoKeywords, setAutoKeywords] = useState('');
  const [autoCount, setAutoCount] = useState(3);
  const [autoNsfw, setAutoNsfw] = useState<'all' | 'nsfw' | 'sfw'>('all');
  const [autoPromo, setAutoPromo] = useState<FiltrePromo>('all');
  const [autoRejetes, setAutoRejetes] = useState<Array<{ name: string; subscribers: number; promo?: NiveauPromo; promoRaison?: string }>>([]);
  const [autoRisque, setAutoRisque] = useState<Array<{ name: string; subscribers: number; mot: string }>>([]);
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoError, setAutoError] = useState<DetailErreur | null>(null);
  const [autoResults, setAutoResults] = useState<AutoResult[]>([]);
  const [autoAlerte, setAutoAlerte] = useState('');
  const [autoActiviteIncomplete, setAutoActiviteIncomplete] = useState(false);

  const [comptes, setComptes] = useState<CompteReddit[]>([]);
  const [compteId, setCompteId] = useState('');

  // Comptes Reddit + compte mémorisé pour le tracking (sinon le premier connecté)
  useEffect(() => {
    Promise.all([
      fetch('/api/accounts').then(r => (r.ok ? r.json() : [])),
      fetch('/api/tracking/account').then(r => (r.ok ? r.json() : {})),
    ]).then(([liste, pref]: [CompteReddit[], { accountId?: string }]) => {
      setComptes(liste);
      const memorise = liste.find(a => a.id === pref.accountId);
      const defaut = memorise ?? liste.find(a => a.status === 'connected') ?? liste[0];
      if (defaut) setCompteId(defaut.id);
    }).catch(() => {});
  }, []);

  function changerCompte(id: string) {
    setCompteId(id);
    fetch('/api/tracking/account', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: id }),
    }).catch(() => {});
  }

  const compteChoisi = comptes.find(a => a.id === compteId);

  const fetchWatches = useCallback(async () => {
    try {
      const res = await fetch('/api/tracking');
      if (res.ok) {
        setWatches(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchWatches(); }, [fetchWatches]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newSub.trim()) return;
    setAdding(true);
    setError('');
    try {
      const res = await fetch('/api/tracking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subredditName: newSub.trim(), accountId: compteId || undefined }),
      });
      if (res.ok) {
        setNewSub('');
        await fetchWatches();
      } else {
        const data = await res.json();
        setError(data.error || 'Erreur');
      }
    } finally {
      setAdding(false);
    }
  }

  async function handleAddFromSearch(name: string) {
    setAdding(true);
    setError('');
    try {
      const res = await fetch('/api/tracking', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subredditName: name, accountId: compteId || undefined }),
      });
      if (res.ok) {
        setSearchResults(prev => prev.map(r =>
          r.name.toLowerCase() === name.toLowerCase() ? { ...r, alreadyTracked: true } : r
        ));
        await fetchWatches();
      } else {
        const data = await res.json();
        setError(data.error || 'Erreur');
      }
    } finally {
      setAdding(false);
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim() || searchQuery.trim().length < 2) return;
    setSearching(true);
    setSearchError(null);
    setSearchResults([]);
    try {
      const res = await fetch(`/api/tracking/search?q=${encodeURIComponent(searchQuery.trim())}${compteId ? `&accountId=${encodeURIComponent(compteId)}` : ''}`);
      if (res.ok) {
        setSearchResults(await res.json());
      } else {
        const data = await res.json();
        setSearchError({ ...data, error: data.error || 'Erreur de recherche' });
      }
    } catch {
      setSearchError({ error: 'Erreur de connexion' });
    } finally {
      setSearching(false);
    }
  }

  async function handleAutoTrack(e: React.FormEvent) {
    e.preventDefault();
    if (autoKeywords.trim().length < 2) return;
    setAutoRunning(true);
    setAutoError(null);
    setAutoResults([]);
    setAutoRejetes([]);
    setAutoRisque([]);
    setAutoAlerte('');
    setAutoActiviteIncomplete(false);
    try {
      const res = await fetch('/api/tracking/auto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: autoKeywords, count: autoCount, nsfwFilter: autoNsfw, promoFilter: autoPromo, accountId: compteId || undefined }),
      });
      const data = await res.json();
      if (res.ok) {
        setAutoResults(data.results);
        setAutoRejetes(data.rejetes || []);
        setAutoRisque(data.aRisque || []);
        setAutoAlerte(data.alerte || '');
        setAutoActiviteIncomplete(!!data.activiteIncomplete);
        if (data.results.length === 0) {
          setAutoError({ error: autoPromo !== 'all'
            ? 'Aucun subreddit compatible avec la promo trouvé pour ces mots-clés (essayez d\'autres mots-clés ou un filtre moins strict).'
            : 'Aucun subreddit trouvé pour ces mots-clés.' });
        }
        await fetchWatches();
      } else {
        setAutoError({ ...data, error: data.error || 'Erreur' });
      }
    } catch {
      setAutoError({ error: 'Erreur de connexion' });
    } finally {
      setAutoRunning(false);
    }
  }

  async function handleRemove(id: string) {
    await fetch(`/api/tracking/${id}`, { method: 'DELETE' });
    setWatches(prev => prev.filter(w => w.id !== id));
  }

  function formatHours(json: string): string {
    try {
      const hours: number[] = JSON.parse(json);
      if (!Array.isArray(hours) || hours.length === 0) return '—';
      return hours.map(h => `${h}h`).join(', ');
    } catch {
      return '—';
    }
  }

  function parseJson(json: string, fallback: any = []) {
    try { return JSON.parse(json); } catch { return fallback; }
  }

  function getGrowth(snapshots: Snapshot[]): { value: number; label: string } | null {
    if (snapshots.length < 2) return null;
    const latest = snapshots[0].subscribers;
    const oldest = snapshots[snapshots.length - 1].subscribers;
    if (oldest === 0) return null;
    const diff = latest - oldest;
    const pct = ((diff / oldest) * 100).toFixed(2);
    return { value: diff, label: `${diff >= 0 ? '+' : ''}${diff} (${diff >= 0 ? '+' : ''}${pct}%)` };
  }

  function getRulesSummary(sub: SubredditInfo) {
    const warnings: string[] = [];
    if (sub.flairRequired) warnings.push('Flair obligatoire');
    const titleReq = parseJson(sub.titleRequired);
    if (titleReq.length > 0) warnings.push(`Titre doit contenir: ${titleReq.join(', ')}`);
    const titleBl = parseJson(sub.titleBlacklist);
    if (titleBl.length > 0) warnings.push(`Mots interdits: ${titleBl.join(', ')}`);
    if (sub.postType === 'self') warnings.push('Texte uniquement');
    if (sub.postType === 'link') warnings.push('Lien uniquement');
    return warnings;
  }

  const totalTracked = watches.length;
  const totalSubscribers = watches.reduce((sum, w) => {
    const latest = w.snapshots[0];
    return sum + (latest?.subscribers ?? w.subreddit.subscribers ?? 0);
  }, 0);
  const avgActivity = watches.length > 0
    ? watches.reduce((sum, w) => sum + (w.snapshots[0]?.postsLast24h ?? 0), 0) / watches.length
    : 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">Chargement...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 w-full">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Tracking Subreddits</h2>
          <p className="text-muted-foreground">
            Suivi automatique de l&apos;activité, croissance, tendances et règles de publication
          </p>
        </div>
        <div className="space-y-1">
          <label htmlFor="compte-tracking" className="text-sm font-medium">Compte Reddit utilisé</label>
          {comptes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun compte : ajoutez-en un dans <a href="/accounts" className="text-primary underline">Comptes</a>.
            </p>
          ) : (
            <>
              <select
                id="compte-tracking"
                value={compteId}
                onChange={e => changerCompte(e.target.value)}
                className="flex h-9 min-w-[14rem] rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {comptes.map(a => (
                  <option key={a.id} value={a.id}>
                    u/{a.username}{a.status === 'connected' ? '' : ' (déconnecté)'}
                  </option>
                ))}
              </select>
              {compteChoisi && compteChoisi.status !== 'connected' ? (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3 w-3 inline mr-1" />
                  Compte déconnecté : <a href="/accounts" className="underline">connectez-le</a> ou choisissez-en un autre.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Recherches, ajouts et relevés toutes les 6 h.</p>
              )}
            </>
          )}
        </div>
      </div>

      {/* Suivi automatique par mots-clés */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Zap className="h-5 w-5" />
            Suivi automatique par mots-clés
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Cherche les subreddits liés aux mots-clés et suit automatiquement les plus grands et les plus actifs
            (classement : abonnés + posts des dernières 24h).
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleAutoTrack} className="space-y-3">
            <div className="space-y-1">
              <label className="text-sm font-medium">Mots-clés</label>
              <Input
                placeholder="ex: redhead, ginger, bangs (séparés par des virgules)"
                value={autoKeywords}
                onChange={e => setAutoKeywords(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-3 items-end">
              <div className="space-y-1">
                <label className="text-sm font-medium">Nombre de subreddits</label>
                <Input
                  type="number"
                  min={1}
                  max={20}
                  value={autoCount}
                  onChange={e => setAutoCount(Math.min(Math.max(parseInt(e.target.value, 10) || 1, 1), 20))}
                  className="w-28"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Contenu</label>
                <select
                  value={autoNsfw}
                  onChange={e => setAutoNsfw(e.target.value as 'all' | 'nsfw' | 'sfw')}
                  className="flex h-9 rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="all">Tous</option>
                  <option value="nsfw">NSFW uniquement</option>
                  <option value="sfw">SFW uniquement</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Promo / CTA</label>
                <select
                  value={autoPromo}
                  onChange={e => setAutoPromo(e.target.value as FiltrePromo)}
                  className="flex h-9 rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  title="Ne garder que les subreddits dont les règles acceptent les liens / usernames vers d'autres comptes (Telegram, OnlyFans, MYM…)"
                >
                  {FILTRES_PROMO.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
              </div>
              <Button type="submit" disabled={autoRunning || autoKeywords.trim().length < 2}>
                {autoRunning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Zap className="h-4 w-4 mr-2" />}
                {autoRunning ? 'Recherche et analyse...' : `Trouver et suivre les ${autoCount} meilleurs`}
              </Button>
            </div>
            {autoRunning && (
              <p className="text-xs text-muted-foreground">
                Recherche, {autoPromo !== 'all' && <>vérification des règles (promo), </>}mesure de l&apos;activité puis récupération des règles :
                compter environ {autoPromo !== 'all' ? '1 à 2 min' : '30 s à 1 min'}.
              </p>
            )}
            {autoPromo !== 'all' && !autoRunning && (
              <p className="text-xs text-muted-foreground">
                Les règles de chaque subreddit sont lues avant le classement : ceux qui interdisent l&apos;auto-promo,
                la publicité ou la mention de comptes (Telegram, OnlyFans, MYM, réseaux…) sont écartés.
                Détection par mots-clés dans les règles : vérifiez quand même les règles avant de publier.
              </p>
            )}
          </form>
          <ErreurReddit erreur={autoError} />

          {autoAlerte && (
            <div className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span>
                Ajout interrompu : {autoAlerte}. Les subreddits « Non traité » n&apos;ont pas été ajoutés : relancez plus tard.
              </span>
            </div>
          )}
          {autoActiviteIncomplete && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-3 w-3 inline mr-1" />
              L&apos;activité de certains subreddits n&apos;a pas pu être mesurée (« ? ») : le classement est moins fiable.
            </p>
          )}
          {autoResults.length > 0 && (
            <div className="rounded-lg border overflow-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50">
                  <tr>
                    <th className="text-left p-2 font-medium">#</th>
                    <th className="text-left p-2 font-medium">Subreddit</th>
                    <th className="text-right p-2 font-medium">Abonnés</th>
                    <th className="text-right p-2 font-medium">Posts/24h</th>
                    <th className="text-center p-2 font-medium">Promo</th>
                    <th className="text-center p-2 font-medium">Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {autoResults.map((r, i) => (
                    <tr key={r.name} className="border-b last:border-0">
                      <td className="p-2 text-muted-foreground">{i + 1}</td>
                      <td className="p-2 font-medium">
                        r/{r.name}
                        {r.isNsfw && <Badge variant="destructive" className="ml-2 text-[10px]">NSFW</Badge>}
                      </td>
                      <td className="p-2 text-right font-mono">{r.subscribers.toLocaleString('fr-FR')}</td>
                      <td className="p-2 text-right font-mono" title={r.activiteInconnue ? 'Activité non mesurée : Reddit a refusé la requête' : undefined}>
                        {r.activiteInconnue ? '?' : r.postsLast24h >= 100 ? '100+' : r.postsLast24h}
                      </td>
                      <td className="p-2 text-center">
                        {r.promo ? <PromoBadge niveau={r.promo} raison={r.promoRaison} /> : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="p-2 text-center">
                        <Badge variant={AUTO_STATUS[r.status]?.variant ?? 'destructive'} title={r.error}>
                          {AUTO_STATUS[r.status]?.label ?? r.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {autoRejetes.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">
                {autoRejetes.length} subreddit{autoRejetes.length > 1 ? 's' : ''} écarté{autoRejetes.length > 1 ? 's' : ''} car leurs règles refusent la promo
              </summary>
              <ul className="mt-2 space-y-1">
                {autoRejetes.map(r => (
                  <li key={r.name} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">r/{r.name}</span>
                    <span className="text-xs text-muted-foreground">{r.subscribers.toLocaleString('fr-FR')} abonnés</span>
                    {r.promo && <PromoBadge niveau={r.promo} raison={r.promoRaison} />}
                    {r.promoRaison && <span className="text-xs text-muted-foreground">{r.promoRaison}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {autoRisque.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-amber-600 dark:text-amber-400">
                {autoRisque.length} subreddit{autoRisque.length > 1 ? 's' : ''} à risque écarté{autoRisque.length > 1 ? 's' : ''} (liste noire, Paramètres avancés)
              </summary>
              <ul className="mt-2 space-y-1">
                {autoRisque.map(r => (
                  <li key={r.name} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">r/{r.name}</span>
                    <span className="text-xs text-muted-foreground">{r.subscribers.toLocaleString('fr-FR')} abonnés · mot-clé « {r.mot} »</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </CardContent>
      </Card>

      {/* Ajouter un subreddit directement */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <form onSubmit={handleAdd} className="flex gap-3 items-end">
            <div className="flex-1">
              <label className="text-sm font-medium mb-1 block">Ajouter un subreddit à suivre</label>
              <Input
                placeholder="ex: webdev, reactjs, programming..."
                value={newSub}
                onChange={e => setNewSub(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={adding || !newSub.trim()}>
              {adding ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
              {adding ? 'Vérification...' : 'Suivre'}
            </Button>
          </form>
          {error && <p className="text-sm text-destructive">{error}</p>}

          {/* Recherche par mots-clés */}
          <div className="border-t pt-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowSearch(!showSearch)}
              className="mb-2"
            >
              <Search className="h-4 w-4 mr-2" />
              {showSearch ? 'Masquer la recherche' : 'Rechercher par mots-clés'}
            </Button>

            {showSearch && (
              <div className="space-y-3">
                <form onSubmit={handleSearch} className="flex gap-3 items-end">
                  <div className="flex-1">
                    <Input
                      placeholder="Rechercher des subreddits par mots-clés..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <Button type="submit" variant="secondary" disabled={searching || searchQuery.trim().length < 2}>
                    {searching ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Search className="h-4 w-4 mr-2" />}
                    {searching ? 'Recherche...' : 'Chercher'}
                  </Button>
                </form>
                <ErreurReddit erreur={searchError} />

                {searchResults.length > 0 && (
                  <div className="rounded-lg border overflow-auto max-h-80">
                    <table className="w-full text-sm">
                      <thead className="border-b bg-muted/50">
                        <tr>
                          <th className="text-left p-2 font-medium">Subreddit</th>
                          <th className="text-right p-2 font-medium">Abonnés</th>
                          <th className="text-left p-2 font-medium">Description</th>
                          <th className="text-center p-2 font-medium">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {searchResults.map(r => (
                          <tr key={r.name} className="border-b last:border-0">
                            <td className="p-2 font-medium">
                              r/{r.name}
                              {r.isNsfw && <Badge variant="destructive" className="ml-2 text-[10px]">NSFW</Badge>}
                              {r.risque && (
                                <span title={`Mot-clé « ${r.risque} » de la liste noire : subreddit à risque pour le compte`}>
                                  <Badge variant="warning" className="ml-2 text-[10px]">À risque</Badge>
                                </span>
                              )}
                            </td>
                            <td className="p-2 text-right font-mono">{r.subscribers.toLocaleString('fr-FR')}</td>
                            <td className="p-2 text-muted-foreground text-xs max-w-[200px] truncate">{r.description}</td>
                            <td className="p-2 text-center">
                              {r.alreadyTracked ? (
                                <Badge variant="secondary"><CheckCircle2 className="h-3 w-3 mr-1" />Suivi</Badge>
                              ) : (
                                <Button size="sm" variant="outline" disabled={adding} onClick={() => handleAddFromSearch(r.name)}>
                                  <Plus className="h-3 w-3 mr-1" />Suivre
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Stats globales */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30">
                <Radar className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{totalTracked}</p>
                <p className="text-xs text-muted-foreground">Subreddits suivis</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-green-100 dark:bg-green-900/30">
                <Users className="h-5 w-5 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{totalSubscribers.toLocaleString('fr-FR')}</p>
                <p className="text-xs text-muted-foreground">Abonnés cumulés</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-900/30">
                <TrendingUp className="h-5 w-5 text-purple-600 dark:text-purple-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{avgActivity.toFixed(0)}</p>
                <p className="text-xs text-muted-foreground">Posts/24h en moyenne</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Liste des subreddits suivis */}
      {watches.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            Aucun subreddit suivi. Ajoutez-en un ci-dessus pour commencer le tracking.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {watches.map(w => {
            const latest = w.snapshots[0];
            const growth = getGrowth(w.snapshots);
            const isExpanded = expanded === w.id;
            const warnings = getRulesSummary(w.subreddit);
            const rules = parseJson(w.subreddit.rules, []);

            return (
              <Card key={w.id} className="overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 flex-wrap">
                      <CardTitle className="text-lg">r/{w.subreddit.name}</CardTitle>
                      {w.subreddit.isNsfw && <Badge variant="destructive" className="text-xs">NSFW</Badge>}
                      {(() => {
                        const ev = evaluerPromo(w.subreddit);
                        return <PromoBadge niveau={ev.niveau} raison={ev.raison} explicite={ev.explicite} className="text-xs" />;
                      })()}
                      {growth && (
                        <Badge variant={growth.value >= 0 ? 'success' : 'destructive'} className="text-xs">
                          {growth.label}
                        </Badge>
                      )}
                      {w.subreddit.lastRulesCheck && (
                        <Badge variant="outline" className="text-xs">
                          <Shield className="h-3 w-3 mr-1" />
                          Règles OK
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpanded(isExpanded ? null : w.id)}
                      >
                        <Eye className="h-4 w-4 mr-1" />
                        {isExpanded ? 'Masquer' : 'Détails'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => handleRemove(w.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {/* Règles de publication */}
                  {warnings.length > 0 && (
                    <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                      <div className="flex items-center gap-2 mb-1">
                        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        <span className="text-sm font-medium text-amber-800 dark:text-amber-300">Contraintes de publication</span>
                      </div>
                      <ul className="text-xs text-amber-700 dark:text-amber-400 space-y-0.5">
                        {warnings.map((w, i) => <li key={i}>• {w}</li>)}
                      </ul>
                    </div>
                  )}

                  {/* Stats actuelles */}
                  {latest ? (
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-center">
                      <div>
                        <div className="flex items-center justify-center gap-1 mb-1">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <p className="text-lg font-bold">{latest.subscribers.toLocaleString('fr-FR')}</p>
                        <p className="text-[11px] text-muted-foreground">Abonnés</p>
                      </div>
                      <div>
                        <div className="flex items-center justify-center gap-1 mb-1">
                          <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <p className="text-lg font-bold">{latest.activeUsers.toLocaleString('fr-FR')}</p>
                        <p className="text-[11px] text-muted-foreground">En ligne</p>
                      </div>
                      <div>
                        <div className="flex items-center justify-center gap-1 mb-1">
                          <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <p className="text-lg font-bold">{latest.postsLast24h}</p>
                        <p className="text-[11px] text-muted-foreground">Posts/24h</p>
                      </div>
                      <div>
                        <div className="flex items-center justify-center gap-1 mb-1">
                          <ArrowUp className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <p className="text-lg font-bold">{latest.avgScore.toFixed(0)}</p>
                        <p className="text-[11px] text-muted-foreground">Score moyen</p>
                      </div>
                      <div>
                        <div className="flex items-center justify-center gap-1 mb-1">
                          <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <p className="text-lg font-bold">{formatHours(latest.topPostingHours)}</p>
                        <p className="text-[11px] text-muted-foreground">Heures de pic</p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      En attente du premier snapshot (prochaine vérification dans ~6h max)
                    </p>
                  )}

                  {/* Détails étendus */}
                  {isExpanded && (
                    <div className="mt-6 border-t pt-4 space-y-4">
                      {/* Règles communautaires */}
                      {rules.length > 0 && (
                        <div>
                          <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                            <FileText className="h-4 w-4" />
                            Règles communautaires ({rules.length})
                          </h4>
                          <div className="space-y-1">
                            {rules.map((rule: any, i: number) => (
                              <div key={i} className="text-xs p-2 rounded bg-muted/50">
                                <span className="font-medium">{rule.title}</span>
                                {rule.description && (
                                  <span className="text-muted-foreground ml-2">— {rule.description}</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Historique snapshots */}
                      {w.snapshots.length > 0 && (
                        <div>
                          <h4 className="text-sm font-semibold mb-3">Historique des snapshots</h4>
                          <div className="rounded-lg border overflow-auto">
                            <table className="w-full text-sm">
                              <thead className="border-b bg-muted/50">
                                <tr>
                                  <th className="text-left p-2 font-medium">Date</th>
                                  <th className="text-right p-2 font-medium">Abonnés</th>
                                  <th className="text-right p-2 font-medium">En ligne</th>
                                  <th className="text-right p-2 font-medium">Posts/24h</th>
                                  <th className="text-right p-2 font-medium">Score moy.</th>
                                  <th className="text-right p-2 font-medium">Comments moy.</th>
                                  <th className="text-left p-2 font-medium">Heures de pic</th>
                                </tr>
                              </thead>
                              <tbody>
                                {w.snapshots.map((s, i) => {
                                  const prevSub = w.snapshots[i + 1]?.subscribers;
                                  const subDiff = prevSub != null ? s.subscribers - prevSub : null;

                                  return (
                                    <tr key={s.id} className="border-b last:border-0">
                                      <td className="p-2 text-muted-foreground whitespace-nowrap">
                                        {new Date(s.checkedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                                      </td>
                                      <td className="p-2 text-right font-mono">
                                        {s.subscribers.toLocaleString('fr-FR')}
                                        {subDiff != null && subDiff !== 0 && (
                                          <span className={`ml-1 text-xs ${subDiff > 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                                            {subDiff > 0 ? '+' : ''}{subDiff}
                                          </span>
                                        )}
                                      </td>
                                      <td className="p-2 text-right font-mono">{s.activeUsers.toLocaleString('fr-FR')}</td>
                                      <td className="p-2 text-right font-mono">{s.postsLast24h}</td>
                                      <td className="p-2 text-right font-mono">{s.avgScore.toFixed(1)}</td>
                                      <td className="p-2 text-right font-mono">{s.avgComments.toFixed(1)}</td>
                                      <td className="p-2 text-muted-foreground">{formatHours(s.topPostingHours)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Recommandation */}
                      {latest && (
                        <div className="p-3 rounded-lg bg-primary/5 border border-primary/20">
                          <p className="text-sm font-medium text-primary mb-1">Recommandation de publication</p>
                          <p className="text-sm text-muted-foreground">
                            Les heures de pic pour r/{w.subreddit.name} sont <strong>{formatHours(latest.topPostingHours)}</strong>.
                            {latest.postsLast24h > 50
                              ? ' Subreddit très actif — vos posts risquent d\'être noyés rapidement.'
                              : latest.postsLast24h > 10
                                ? ' Activité modérée — bon moment pour publier.'
                                : ' Faible activité — vos posts resteront visibles plus longtemps.'}
                            {' '}Score moyen : {latest.avgScore.toFixed(0)}, commentaires moyens : {latest.avgComments.toFixed(0)}.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
