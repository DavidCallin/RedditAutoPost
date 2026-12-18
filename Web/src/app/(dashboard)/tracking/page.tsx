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
}

interface AutoResult {
  name: string;
  subscribers: number;
  isNsfw: boolean;
  postsLast24h: number;
  status: 'created' | 'reactivated' | 'already' | 'not_found' | 'error';
  error?: string;
}

const AUTO_STATUS: Record<AutoResult['status'], { label: string; variant: 'success' | 'secondary' | 'destructive' }> = {
  created: { label: 'Ajouté', variant: 'success' },
  reactivated: { label: 'Réactivé', variant: 'success' },
  already: { label: 'Déjà suivi', variant: 'secondary' },
  not_found: { label: 'Inaccessible', variant: 'destructive' },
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
  const [searchError, setSearchError] = useState('');
  const [showSearch, setShowSearch] = useState(false);

  const [autoKeywords, setAutoKeywords] = useState('');
  const [autoCount, setAutoCount] = useState(3);
  const [autoNsfw, setAutoNsfw] = useState<'all' | 'nsfw' | 'sfw'>('all');
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoError, setAutoError] = useState('');
  const [autoResults, setAutoResults] = useState<AutoResult[]>([]);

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
        body: JSON.stringify({ subredditName: newSub.trim() }),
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
        body: JSON.stringify({ subredditName: name }),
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
    setSearchError('');
    setSearchResults([]);
    try {
      const res = await fetch(`/api/tracking/search?q=${encodeURIComponent(searchQuery.trim())}`);
      if (res.ok) {
        setSearchResults(await res.json());
      } else {
        const data = await res.json();
        setSearchError(data.error || 'Erreur de recherche');
      }
    } catch {
      setSearchError('Erreur de connexion');
    } finally {
      setSearching(false);
    }
  }

  async function handleAutoTrack(e: React.FormEvent) {
    e.preventDefault();
    if (autoKeywords.trim().length < 2) return;
    setAutoRunning(true);
    setAutoError('');
    setAutoResults([]);
    try {
      const res = await fetch('/api/tracking/auto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keywords: autoKeywords, count: autoCount, nsfwFilter: autoNsfw }),
      });
      const data = await res.json();
      if (res.ok) {
        setAutoResults(data.results);
        if (data.results.length === 0) setAutoError('Aucun subreddit trouvé pour ces mots-clés.');
        await fetchWatches();
      } else {
        setAutoError(data.error || 'Erreur');
      }
    } catch {
      setAutoError('Erreur de connexion');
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
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Tracking Subreddits</h2>
        <p className="text-muted-foreground">
          Suivi automatique de l&apos;activité, croissance, tendances et règles de publication
        </p>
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
              <Button type="submit" disabled={autoRunning || autoKeywords.trim().length < 2}>
                {autoRunning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Zap className="h-4 w-4 mr-2" />}
                {autoRunning ? 'Recherche et analyse...' : `Trouver et suivre les ${autoCount} meilleurs`}
              </Button>
            </div>
            {autoRunning && (
              <p className="text-xs text-muted-foreground">
                Recherche, mesure de l&apos;activité puis récupération des règles : compter environ 30 s à 1 min.
              </p>
            )}
          </form>
          {autoError && <p className="text-sm text-destructive">{autoError}</p>}

          {autoResults.length > 0 && (
            <div className="rounded-lg border overflow-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50">
                  <tr>
                    <th className="text-left p-2 font-medium">#</th>
                    <th className="text-left p-2 font-medium">Subreddit</th>
                    <th className="text-right p-2 font-medium">Abonnés</th>
                    <th className="text-right p-2 font-medium">Posts/24h</th>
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
                      <td className="p-2 text-right font-mono">{r.postsLast24h >= 100 ? '100+' : r.postsLast24h}</td>
                      <td className="p-2 text-center">
                        <Badge variant={AUTO_STATUS[r.status].variant} title={r.error}>
                          {AUTO_STATUS[r.status].label}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
                {searchError && <p className="text-sm text-destructive">{searchError}</p>}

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
