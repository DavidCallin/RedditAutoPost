import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { Textarea } from '@renderer/components/ui/textarea';
import { Label } from '@renderer/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@renderer/components/ui/select';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { Campaign, RedditAccount } from '@shared/types/index';
import { Save, ArrowLeft } from 'lucide-react';

export function CampaignEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id;

  const [accounts, setAccounts] = useState<RedditAccount[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    description: '',
    accountId: '',
    keywords: '',
    title: '',
    content: '',
    url: '',
    targetCount: 3,
    mode: 'manual' as 'manual' | 'automatic',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });

  useEffect(() => {
    async function load() {
      const accs = await ipc<RedditAccount[]>(IPC_CHANNELS.ACCOUNTS_LIST);
      setAccounts(accs);

      if (id) {
        const campaign = await ipc<Campaign>(IPC_CHANNELS.CAMPAIGNS_GET, id);
        if (campaign) {
          setForm({
            name: campaign.name,
            description: campaign.description,
            accountId: campaign.accountId || '',
            keywords: campaign.keywords,
            title: campaign.title,
            content: campaign.content,
            url: campaign.url,
            targetCount: campaign.targetCount,
            mode: campaign.mode as 'manual' | 'automatic',
            timezone: campaign.timezone,
          });
        }
        setLoading(false);
      }
    }
    load();
  }, [id]);

  function update(field: string, value: unknown) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleSave() {
    if (!form.name.trim()) {
      showToast({ title: 'Le nom est requis', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const data = { ...form, accountId: form.accountId || null };
      if (isNew) {
        await ipc(IPC_CHANNELS.CAMPAIGNS_CREATE, data);
        showToast({ title: 'Campagne créée' });
      } else {
        await ipc(IPC_CHANNELS.CAMPAIGNS_UPDATE, { id, ...data });
        showToast({ title: 'Campagne enregistrée' });
      }
      navigate('/campaigns');
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-muted-foreground">Chargement...</div>;
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/campaigns')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            {isNew ? 'Nouvelle campagne' : 'Modifier la campagne'}
          </h2>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Informations générales</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nom *</Label>
            <Input id="name" value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="Ma campagne" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <Textarea id="description" value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Description de la campagne..." rows={3} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Compte Reddit</Label>
              <Select value={form.accountId} onValueChange={(v) => update('accountId', v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un compte" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>{acc.username}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Mode</Label>
              <Select value={form.mode} onValueChange={(v) => update('mode', v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual">Manuel</SelectItem>
                  <SelectItem value="automatic">Automatique</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recherche</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="keywords">Mots-clés (séparés par des virgules)</Label>
            <Input id="keywords" value={form.keywords} onChange={(e) => update('keywords', e.target.value)} placeholder="dev web, marketing, tech" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="targetCount">Nombre de subreddits</Label>
            <Input id="targetCount" type="number" min={1} max={100} value={form.targetCount} onChange={(e) => update('targetCount', parseInt(e.target.value) || 3)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contenu de la publication</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Titre</Label>
            <Input id="title" value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="Titre de la publication" maxLength={300} />
            <p className="text-xs text-muted-foreground">{form.title.length}/300 caractères</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="content">Contenu</Label>
            <Textarea id="content" value={form.content} onChange={(e) => update('content', e.target.value)} placeholder="Contenu de la publication..." rows={8} />
            <p className="text-xs text-muted-foreground">{form.content.length} caractères</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="url">URL (optionnel)</Label>
            <Input id="url" value={form.url} onChange={(e) => update('url', e.target.value)} placeholder="https://example.com" type="url" />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => navigate('/campaigns')}>Annuler</Button>
        <Button onClick={handleSave} disabled={saving}>
          <Save className="h-4 w-4 mr-2" />
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </Button>
      </div>
    </div>
  );
}
