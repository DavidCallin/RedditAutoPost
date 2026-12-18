'use client';

import Link from 'next/link';
import { useEffect, useState, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, Play, Square, Loader2 } from 'lucide-react';
import { CampaignLiveBanner, type LiveProgress } from '@/components/CampaignLiveBanner';

type Campaign = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  mode: string;
};

type Progress = LiveProgress & {
  running: boolean;
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  current: string | null;
};

const statusLabels: Record<string, string> = {
  draft: 'Brouillon', preparing: 'Préparation', searching: 'Recherche',
  awaiting_validation: 'Validation', scheduled: 'Programmée', running: 'En cours',
  completed: 'Terminée', completed_with_errors: 'Erreurs', cancelled: 'Annulée',
};

const statusVariants: Record<string, 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline'> = {
  draft: 'secondary', running: 'default', completed: 'success',
  completed_with_errors: 'warning', failed: 'destructive', cancelled: 'outline',
};

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [progresses, setProgresses] = useState<Record<string, Progress>>({});
  const [actionMsg, setActionMsg] = useState('');
  const pollRef = useRef<Record<string, ReturnType<typeof setInterval>>>({});

  async function load() {
    const res = await fetch('/api/campaigns');
    if (res.ok) setCampaigns(await res.json());
  }

  useEffect(() => {
    load();
    return () => {
      Object.values(pollRef.current).forEach(clearInterval);
    };
  }, []);

  function startPolling(campaignId: string) {
    if (pollRef.current[campaignId]) return;
    pollRef.current[campaignId] = setInterval(async () => {
      try {
        const res = await fetch(`/api/campaigns/${campaignId}/status`);
        const progress: Progress = await res.json();
        setProgresses((prev) => ({ ...prev, [campaignId]: progress }));
        if (!progress.running) {
          clearInterval(pollRef.current[campaignId]);
          delete pollRef.current[campaignId];
          await load();
        }
      } catch {
        clearInterval(pollRef.current[campaignId]);
        delete pollRef.current[campaignId];
      }
    }, 2000);
  }

  async function handleLaunch(id: string) {
    setActionMsg('Lancement de la campagne...');
    try {
      const res = await fetch(`/api/campaigns/${id}/launch`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setActionMsg(data.message || 'Campagne lancée');
        startPolling(id);
        await load();
      } else {
        setActionMsg(data.error || 'Erreur');
      }
    } catch {
      setActionMsg('Erreur de connexion');
    }
    setTimeout(() => setActionMsg(''), 4000);
  }

  async function handleCancel(id: string) {
    try {
      const res = await fetch(`/api/campaigns/${id}/cancel`, { method: 'POST' });
      const data = await res.json();
      setActionMsg(data.message || 'Annulation demandée');
      await load();
    } catch {
      setActionMsg('Erreur');
    }
    setTimeout(() => setActionMsg(''), 3000);
  }

  async function handleDelete(id: string) {
    if (!confirm('Supprimer cette campagne ?')) return;
    await fetch('/api/campaigns', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    await load();
  }

  useEffect(() => {
    campaigns.forEach((c) => {
      if (c.status === 'running') startPolling(c.id);
    });
  }, [campaigns]);

  return (
    <div className="space-y-6 w-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Campagnes</h2>
          <p className="text-muted-foreground">{campaigns.length} campagne{campaigns.length !== 1 ? 's' : ''}</p>
        </div>
        <Button asChild>
          <Link href="/campaigns/new"><Plus className="h-4 w-4 mr-2" />Nouvelle campagne</Link>
        </Button>
      </div>

      {actionMsg && (
        <div className="bg-primary/10 text-primary text-sm p-3 rounded-md">{actionMsg}</div>
      )}

      {campaigns.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Aucune campagne. Créez votre première campagne.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {campaigns.map((c) => {
            const progress = progresses[c.id];
            const isRunning = c.status === 'running' || progress?.running;

            return (
              <Card key={c.id}>
                <CardContent className="py-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <Link href={`/campaigns/${c.id}`} className="font-medium hover:text-primary">{c.name}</Link>
                      <p className="text-sm text-muted-foreground">{c.description || 'Pas de description'}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={statusVariants[c.status] || 'secondary'}>
                        {statusLabels[c.status] || c.status}
                      </Badge>

                      {!isRunning && c.mode !== 'quick' && (c.status === 'draft' || c.status === 'completed' || c.status === 'cancelled' || c.status === 'completed_with_errors') && (
                        <Button size="sm" variant="outline" onClick={() => handleLaunch(c.id)}>
                          <Play className="h-3 w-3 mr-1" />
                          Lancer
                        </Button>
                      )}

                      {isRunning && (
                        <Button size="sm" variant="outline" onClick={() => handleCancel(c.id)}>
                          <Square className="h-3 w-3 mr-1" />
                          Annuler
                        </Button>
                      )}

                      {!isRunning && (
                        <button
                          onClick={() => handleDelete(c.id)}
                          className="p-2 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isRunning && progress && (
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        <span>
                          {progress.completed}/{progress.total} subreddits
                          {progress.current && ` — r/${progress.current}`}
                        </span>
                        <span className="text-green-600">{progress.succeeded} OK</span>
                        {progress.failed > 0 && <span className="text-red-600">{progress.failed} erreur{progress.failed > 1 ? 's' : ''}</span>}
                      </div>
                      <CampaignLiveBanner
                        progress={progress}
                        campaignName={c.name}
                        onContinuer={async () => { await fetch(`/api/campaigns/${c.id}/continue`, { method: 'POST' }); }}
                      />
                      <div className="w-full bg-muted rounded-full h-1.5">
                        <div
                          className="bg-primary h-1.5 rounded-full transition-all"
                          style={{ width: `${progress.total > 0 ? (progress.completed / progress.total) * 100 : 0}%` }}
                        />
                      </div>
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
