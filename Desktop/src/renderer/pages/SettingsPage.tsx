import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { Label } from '@renderer/components/ui/label';
import { Switch } from '@renderer/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@renderer/components/ui/select';
import { Badge } from '@renderer/components/ui/badge';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { WorkerState } from '@shared/types/index';
import { Save, RotateCcw, Play, Square, RefreshCw } from 'lucide-react';

export function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [workerState, setWorkerState] = useState<WorkerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [s, w] = await Promise.all([
        ipc<Record<string, string>>(IPC_CHANNELS.SETTINGS_GET),
        ipc<WorkerState>(IPC_CHANNELS.WORKER_STATUS),
      ]);
      setSettings(s);
      setWorkerState(w);
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function update(key: string, value: string) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const items = Object.entries(settings).map(([key, value]) => ({ key, value }));
      await ipc(IPC_CHANNELS.SETTINGS_UPDATE, items);
      showToast({ title: 'Paramètres enregistrés' });
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    if (!confirm('Restaurer les paramètres par défaut ?')) return;
    try {
      await ipc(IPC_CHANNELS.SETTINGS_RESET);
      showToast({ title: 'Paramètres restaurés' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  if (loading) return <div className="flex items-center justify-center h-64 text-muted-foreground">Chargement...</div>;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Paramètres</h2>
          <p className="text-muted-foreground">Configuration de l'application</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleReset}>
            <RotateCcw className="h-4 w-4 mr-2" />
            Réinitialiser
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            <Save className="h-4 w-4 mr-2" />
            {saving ? 'Enregistrement...' : 'Enregistrer'}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recherche</CardTitle>
          <CardDescription>Paramètres de recherche de subreddits</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Nombre de subreddits</Label>
              <Input type="number" value={settings['search.subredditCount'] || '3'} onChange={(e) => update('search.subredditCount', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Abonnés minimum</Label>
              <Input type="number" value={settings['search.minSubscribers'] || '1000'} onChange={(e) => update('search.minSubscribers', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Nombre de pages</Label>
              <Input type="number" value={settings['search.pageCount'] || '2'} onChange={(e) => update('search.pageCount', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Facteur de candidats</Label>
              <Input type="number" value={settings['search.candidateFactor'] || '3'} onChange={(e) => update('search.candidateFactor', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Délai entre requêtes (ms)</Label>
              <Input type="number" value={settings['search.delayMs'] || '7000'} onChange={(e) => update('search.delayMs', e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Publication</CardTitle>
          <CardDescription>Paramètres de publication</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Mode par défaut</Label>
              <Select value={settings['pub.mode'] || 'manual'} onValueChange={(v) => update('pub.mode', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manuel</SelectItem>
                  <SelectItem value="automatic">Automatique</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Délai entre publications (ms)</Label>
              <Input type="number" value={settings['pub.delayMs'] || '60000'} onChange={(e) => update('pub.delayMs', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Nombre maximal</Label>
              <Input type="number" value={settings['pub.maxCount'] || '10'} onChange={(e) => update('pub.maxCount', e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Navigateur</CardTitle>
          <CardDescription>Configuration de Chrome/Chromium</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Chemin de Chrome</Label>
            <Input value={settings['chrome.path'] || ''} onChange={(e) => update('chrome.path', e.target.value)} placeholder="/usr/bin/google-chrome" />
          </div>
          <div className="space-y-2">
            <Label>Port de débogage</Label>
            <Input type="number" value={settings['chrome.debugPort'] || '9222'} onChange={(e) => update('chrome.debugPort', e.target.value)} />
          </div>
          <div className="flex items-center gap-2 pt-2">
            <Switch
              checked={settings['chrome.headless'] === 'true'}
              onCheckedChange={(v) => update('chrome.headless', String(v))}
            />
            <div>
              <Label>Mode arrière-plan (headless)</Label>
              <p className="text-xs text-muted-foreground">Chrome s'exécute sans interface visible. Les publications se font en arrière-plan sans ouvrir de fenêtre navigateur.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Worker en arrière-plan</CardTitle>
          <CardDescription>Service responsable des publications programmées</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">État du worker</p>
              <p className="text-sm text-muted-foreground">
                {workerState?.status === 'running' ? `Actif (PID: ${workerState.pid})` : 'Arrêté'}
              </p>
            </div>
            <Badge variant={workerState?.status === 'running' ? 'success' : 'secondary'}>
              {workerState?.status === 'running' ? 'Actif' : 'Arrêté'}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              checked={settings['worker.autoStart'] === 'true'}
              onCheckedChange={(v) => update('worker.autoStart', String(v))}
            />
            <Label>Démarrage automatique avec la session</Label>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => ipc(IPC_CHANNELS.WORKER_START)}>
              <Play className="h-3 w-3 mr-1" />Démarrer
            </Button>
            <Button variant="outline" size="sm" onClick={() => ipc(IPC_CHANNELS.WORKER_STOP)}>
              <Square className="h-3 w-3 mr-1" />Arrêter
            </Button>
            <Button variant="outline" size="sm" onClick={() => ipc(IPC_CHANNELS.WORKER_RESTART)}>
              <RefreshCw className="h-3 w-3 mr-1" />Redémarrer
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            L'ordinateur doit rester allumé, réveillé et connecté à Internet pour que le worker puisse exécuter les publications programmées.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Application</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Fuseau horaire</Label>
            <Input value={settings['app.timezone'] || ''} onChange={(e) => update('app.timezone', e.target.value)} placeholder="Europe/Paris" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
