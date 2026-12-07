import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { Badge } from '@renderer/components/ui/badge';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import type { Schedule, Campaign } from '@shared/types/index';
import { showToast } from '@renderer/components/Toaster';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Plus, X, Clock, Loader2 } from 'lucide-react';
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, addMonths, subMonths } from 'date-fns';
import { fr } from 'date-fns/locale';

const statusLabels: Record<string, string> = {
  pending: 'En attente',
  running: 'En cours',
  executed: 'Exécuté',
  failed: 'Échoué',
  cancelled: 'Annulé',
};

export function CalendarPage() {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'month' | 'list'>('month');
  const [showForm, setShowForm] = useState(false);
  const [campaignId, setCampaignId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function loadSchedules() {
    setLoading(true);
    try {
      const result = await ipc<{ items: Schedule[] }>(IPC_CHANNELS.SCHEDULES_LIST, { pageSize: 100, sortOrder: 'asc' });
      setSchedules(result.items);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function loadCampaigns() {
    try {
      const result = await ipc<{ items: Campaign[] }>(IPC_CHANNELS.CAMPAIGNS_LIST, { pageSize: 100 });
      setCampaigns(result.items.filter((c) => c.status !== 'completed' && c.status !== 'running'));
    } catch (err) {
      console.error(err);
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
    try {
      await ipc(IPC_CHANNELS.SCHEDULES_CREATE, {
        campaignId,
        scheduledAt: new Date(scheduledAt).toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      showToast({ title: 'Campagne programmée avec succès' });
      setShowForm(false);
      setCampaignId('');
      setScheduledAt('');
      loadSchedules();
      loadCampaigns();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel(id: string) {
    if (!confirm('Annuler cette programmation ?')) return;
    try {
      await ipc(IPC_CHANNELS.SCHEDULES_CANCEL, id);
      showToast({ title: 'Programmation annulée' });
      loadSchedules();
      loadCampaigns();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startDay = monthStart.getDay();
  const paddingDays = startDay === 0 ? 6 : startDay - 1;

  function getSchedulesForDay(day: Date) {
    return schedules.filter((s) => isSameDay(new Date(s.scheduledAt), day));
  }

  const now = new Date();
  const minDate = new Date(now.getTime() + 60_000).toISOString().slice(0, 16);

  const pendingSchedules = schedules.filter((s) => s.status === 'pending');
  const pastSchedules = schedules.filter((s) => s.status !== 'pending');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Calendrier</h2>
          <p className="text-muted-foreground">
            {pendingSchedules.length} programmation{pendingSchedules.length !== 1 ? 's' : ''} en attente
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant={view === 'month' ? 'default' : 'outline'} size="sm" onClick={() => setView('month')}>Mois</Button>
          <Button variant={view === 'list' ? 'default' : 'outline'} size="sm" onClick={() => setView('list')}>Liste</Button>
          <Button size="sm" onClick={() => setShowForm(!showForm)}>
            {showForm ? <X className="h-4 w-4 mr-1" /> : <Plus className="h-4 w-4 mr-1" />}
            {showForm ? 'Fermer' : 'Programmer'}
          </Button>
        </div>
      </div>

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
                  <p className="text-sm text-muted-foreground">Aucune campagne disponible.</p>
                ) : (
                  <select
                    value={campaignId}
                    onChange={(e) => setCampaignId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    required
                  >
                    <option value="">Sélectionner une campagne</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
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
                    <CalendarIcon className="h-4 w-4 mr-2" />
                    Programmer
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {view === 'month' ? (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <CardTitle className="text-lg capitalize">
              {format(currentMonth, 'MMMM yyyy', { locale: fr })}
            </CardTitle>
            <Button variant="ghost" size="icon" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-px bg-border rounded-md overflow-hidden">
              {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => (
                <div key={d} className="bg-muted p-2 text-center text-xs font-medium text-muted-foreground">{d}</div>
              ))}
              {Array.from({ length: paddingDays }).map((_, i) => (
                <div key={`pad-${i}`} className="bg-background p-2 min-h-[80px]" />
              ))}
              {days.map((day) => {
                const daySchedules = getSchedulesForDay(day);
                const isToday = isSameDay(day, new Date());
                return (
                  <div key={day.toISOString()} className={`bg-background p-2 min-h-[80px] ${isToday ? 'ring-2 ring-primary ring-inset' : ''}`}>
                    <span className={`text-sm ${isToday ? 'font-bold text-primary' : ''}`}>
                      {format(day, 'd')}
                    </span>
                    <div className="mt-1 space-y-1">
                      {daySchedules.map((s) => (
                        <div
                          key={s.id}
                          className={`text-xs rounded px-1 py-0.5 truncate ${
                            s.status === 'pending'
                              ? 'bg-primary/10 text-primary'
                              : s.status === 'executed'
                                ? 'bg-green-500/10 text-green-600 dark:text-green-400'
                                : s.status === 'failed'
                                  ? 'bg-destructive/10 text-destructive'
                                  : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {format(new Date(s.scheduledAt), 'HH:mm')} {(s.campaign as any)?.name || 'Campagne'}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {loading ? (
            <Card>
              <CardContent className="py-8 text-center text-muted-foreground">Chargement...</CardContent>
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
                            <p className="font-medium">{(s.campaign as any)?.name || 'Campagne'}</p>
                            <p className="text-sm text-muted-foreground">
                              {format(new Date(s.scheduledAt), "EEEE d MMMM yyyy 'à' HH:mm", { locale: fr })}
                            </p>
                            <p className="text-xs text-muted-foreground">{s.timezone}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">{statusLabels[s.status] || s.status}</Badge>
                          <Button variant="ghost" size="icon" onClick={() => handleCancel(s.id)} title="Annuler">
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
                          <p className="font-medium">{(s.campaign as any)?.name || 'Campagne'}</p>
                          <p className="text-sm text-muted-foreground">
                            {format(new Date(s.scheduledAt), 'dd/MM/yyyy HH:mm', { locale: fr })}
                            {s.executedAt && ` · Exécutée le ${format(new Date(s.executedAt), 'dd/MM/yyyy HH:mm', { locale: fr })}`}
                          </p>
                        </div>
                        <Badge variant={s.status === 'executed' ? 'default' : s.status === 'failed' ? 'destructive' : 'outline'}>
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
                    <CalendarIcon className="h-12 w-12 mx-auto mb-4 opacity-30" />
                    <p>Aucune programmation.</p>
                    <p className="text-sm mt-1">Cliquez sur &quot;Programmer&quot; pour planifier une campagne.</p>
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
