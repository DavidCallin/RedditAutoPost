'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { Calendar, Clock, Plus, X, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';

type Campaign = {
  id: string;
  name: string;
  title: string;
  status: string;
};

type Schedule = {
  id: string;
  campaignId: string;
  scheduledAt: string;
  timezone: string;
  status: string;
  executedAt: string | null;
  campaign: { id: string; name: string; title: string; status: string };
};

const statusLabels: Record<string, string> = {
  pending: 'En attente',
  running: 'En cours',
  executed: 'Exécuté',
  cancelled: 'Annulé',
  failed: 'Échoué',
};

const statusVariants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  pending: 'secondary',
  running: 'default',
  executed: 'default',
  cancelled: 'outline',
  failed: 'destructive',
};

export default function CalendarPage() {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [campaignId, setCampaignId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function loadSchedules() {
    try {
      const res = await fetch('/api/schedules');
      const data = await res.json();
      setSchedules(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  async function loadCampaigns() {
    try {
      const res = await fetch('/api/campaigns');
      const data = await res.json();
      setCampaigns(data.filter((c: Campaign) => c.status !== 'completed' && c.status !== 'running'));
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadSchedules();
    loadCampaigns();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!campaignId || !scheduledAt) return;

    setSubmitting(true);
    setMessage(null);

    try {
      const res = await fetch('/api/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId,
          scheduledAt: new Date(scheduledAt).toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setMessage({ type: 'success', text: 'Campagne programmée avec succès !' });
        setShowForm(false);
        setCampaignId('');
        setScheduledAt('');
        loadSchedules();
        loadCampaigns();
      } else {
        setMessage({ type: 'error', text: data.error || 'Erreur lors de la programmation' });
      }
    } catch {
      setMessage({ type: 'error', text: 'Erreur de connexion au serveur' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(id: string) {
    if (!confirm('Annuler cette programmation ?')) return;

    try {
      const res = await fetch(`/api/schedules/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setMessage({ type: 'success', text: 'Programmation annulée' });
        loadSchedules();
        loadCampaigns();
      } else {
        const data = await res.json();
        setMessage({ type: 'error', text: data.error || 'Erreur' });
      }
    } catch {
      setMessage({ type: 'error', text: 'Erreur de connexion au serveur' });
    }
  }

  const now = new Date();
  const minDate = new Date(now.getTime() + 60_000).toISOString().slice(0, 16);

  const pendingSchedules = schedules.filter((s) => s.status === 'pending');
  const pastSchedules = schedules.filter((s) => s.status !== 'pending');

  return (
    <div className="space-y-6 w-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Calendrier</h2>
          <p className="text-muted-foreground">
            {pendingSchedules.length} programmation{pendingSchedules.length !== 1 ? 's' : ''} en attente
          </p>
        </div>
        <Button onClick={() => setShowForm(!showForm)}>
          {showForm ? <X className="h-4 w-4 mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
          {showForm ? 'Fermer' : 'Programmer'}
        </Button>
      </div>

      {message && (
        <Card className={message.type === 'success' ? 'border-green-500/50' : 'border-destructive/50'}>
          <CardContent className="py-3">
            <div className="flex items-center gap-2">
              {message.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
              ) : (
                <AlertCircle className="h-4 w-4 text-destructive" />
              )}
              <p className="text-sm">{message.text}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Programmer une campagne</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Campagne *</label>
                {campaigns.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aucune campagne disponible. Créez une campagne d&apos;abord.
                  </p>
                ) : (
                  <Select
                    value={campaignId}
                    onChange={setCampaignId}
                    placeholder="Sélectionner une campagne"
                    options={campaigns.map((c) => ({ value: c.id, label: c.name }))}
                    required
                  />
                )}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">Date et heure *</label>
                <Input
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  min={minDate}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Fuseau horaire : {Intl.DateTimeFormat().resolvedOptions().timeZone}
                </p>
              </div>

              <Button type="submit" disabled={submitting || !campaignId || !scheduledAt}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Programmation...
                  </>
                ) : (
                  <>
                    <Calendar className="h-4 w-4 mr-2" />
                    Programmer
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Chargement...
          </CardContent>
        </Card>
      ) : (
        <>
          {pendingSchedules.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-lg font-semibold">Programmées</h3>
              {pendingSchedules.map((s) => (
                <Card key={s.id}>
                  <CardContent className="flex items-center justify-between py-4">
                    <div className="flex items-start gap-3">
                      <Clock className="h-5 w-5 text-primary mt-0.5" />
                      <div>
                        <p className="font-medium">{s.campaign.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {new Date(s.scheduledAt).toLocaleString('fr-FR', {
                            weekday: 'long',
                            year: 'numeric',
                            month: 'long',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                        <p className="text-xs text-muted-foreground">{s.timezone}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={statusVariants[s.status] || 'secondary'}>
                        {statusLabels[s.status] || s.status}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleCancel(s.id)}
                        title="Annuler"
                      >
                        <X className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {pastSchedules.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-lg font-semibold text-muted-foreground">Historique</h3>
              {pastSchedules.map((s) => (
                <Card key={s.id} className="opacity-70">
                  <CardContent className="flex items-center justify-between py-4">
                    <div>
                      <p className="font-medium">{s.campaign.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {new Date(s.scheduledAt).toLocaleString('fr-FR', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                        {s.executedAt &&
                          ` · Exécutée le ${new Date(s.executedAt).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}`}
                      </p>
                    </div>
                    <Badge variant={statusVariants[s.status] || 'secondary'}>
                      {statusLabels[s.status] || s.status}
                    </Badge>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {schedules.length === 0 && (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                <Calendar className="h-12 w-12 mx-auto mb-4 opacity-30" />
                <p>Aucune publication programmée.</p>
                <p className="text-sm mt-1">
                  Cliquez sur &quot;Programmer&quot; pour planifier l&apos;exécution d&apos;une campagne.
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
