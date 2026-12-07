'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Radar, Users, TrendingUp, Clock, Trash2, Plus, Eye, MessageCircle, ArrowUp,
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

interface Watch {
  id: string;
  subreddit: { id: string; name: string; subscribers: number | null };
  snapshots: Snapshot[];
  createdAt: string;
}

export default function TrackingPage() {
  const [watches, setWatches] = useState<Watch[]>([]);
  const [loading, setLoading] = useState(true);
  const [newSub, setNewSub] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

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

  function getGrowth(snapshots: Snapshot[]): { value: number; label: string } | null {
    if (snapshots.length < 2) return null;
    const latest = snapshots[0].subscribers;
    const oldest = snapshots[snapshots.length - 1].subscribers;
    if (oldest === 0) return null;
    const diff = latest - oldest;
    const pct = ((diff / oldest) * 100).toFixed(2);
    return { value: diff, label: `${diff >= 0 ? '+' : ''}${diff} (${diff >= 0 ? '+' : ''}${pct}%)` };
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
          Suivi automatique de l'activité, la croissance et les tendances des subreddits — snapshots toutes les 6h
        </p>
      </div>

      {/* Ajouter un subreddit */}
      <Card>
        <CardContent className="pt-6">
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
              <Plus className="h-4 w-4 mr-2" />
              {adding ? 'Ajout...' : 'Suivre'}
            </Button>
          </form>
          {error && <p className="text-sm text-destructive mt-2">{error}</p>}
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

            return (
              <Card key={w.id} className="overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <CardTitle className="text-lg">r/{w.subreddit.name}</CardTitle>
                      {growth && (
                        <Badge variant={growth.value >= 0 ? 'success' : 'destructive'} className="text-xs">
                          {growth.label}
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

                  {/* Historique détaillé */}
                  {isExpanded && w.snapshots.length > 0 && (
                    <div className="mt-6 border-t pt-4">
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

                      {/* Recommandation */}
                      {latest && (
                        <div className="mt-4 p-3 rounded-lg bg-primary/5 border border-primary/20">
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
