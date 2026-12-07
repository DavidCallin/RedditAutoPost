import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { Textarea } from '@renderer/components/ui/textarea';
import { Label } from '@renderer/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@renderer/components/ui/select';
import { Switch } from '@renderer/components/ui/switch';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { Post, RedditAccount } from '@shared/types/index';
import { Save, ArrowLeft } from 'lucide-react';

export function PostEditPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id;

  const [accounts, setAccounts] = useState<RedditAccount[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    accountId: '',
    title: '',
    content: '',
    url: '',
    type: 'text' as 'text' | 'link',
    isDraft: true,
    isTemplate: false,
  });

  useEffect(() => {
    async function load() {
      const accs = await ipc<RedditAccount[]>(IPC_CHANNELS.ACCOUNTS_LIST);
      setAccounts(accs);
      if (id) {
        const post = await ipc<Post>(IPC_CHANNELS.POSTS_GET, id);
        if (post) {
          setForm({
            name: post.name,
            accountId: post.accountId || '',
            title: post.title,
            content: post.content,
            url: post.url,
            type: post.type as 'text' | 'link',
            isDraft: post.isDraft,
            isTemplate: post.isTemplate,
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
      const data = { ...form, accountId: form.accountId || null, campaignId: null };
      if (isNew) {
        await ipc(IPC_CHANNELS.POSTS_CREATE, data);
        showToast({ title: 'Publication créée' });
      } else {
        await ipc(IPC_CHANNELS.POSTS_UPDATE, { id, ...data });
        showToast({ title: 'Publication enregistrée' });
      }
      navigate('/posts');
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="flex items-center justify-center h-64 text-muted-foreground">Chargement...</div>;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/posts')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h2 className="text-3xl font-bold tracking-tight">
          {isNew ? 'Nouvelle publication' : 'Modifier la publication'}
        </h2>
      </div>

      <Card>
        <CardHeader><CardTitle>Informations</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nom *</Label>
            <Input id="name" value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="Nom de la publication" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Compte Reddit</Label>
              <Select value={form.accountId} onValueChange={(v) => update('accountId', v)}>
                <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                <SelectContent>
                  {accounts.map((acc) => <SelectItem key={acc.id} value={acc.id}>{acc.username}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={form.type} onValueChange={(v) => update('type', v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="text">Texte</SelectItem>
                  <SelectItem value="link">Lien</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <Switch checked={form.isDraft} onCheckedChange={(v) => update('isDraft', v)} />
              <Label>Brouillon</Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.isTemplate} onCheckedChange={(v) => update('isTemplate', v)} />
              <Label>Modèle réutilisable</Label>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Contenu</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Titre</Label>
            <Input id="title" value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="Titre du post Reddit" maxLength={300} />
            <p className="text-xs text-muted-foreground">{form.title.length}/300</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="content">Contenu</Label>
            <Textarea id="content" value={form.content} onChange={(e) => update('content', e.target.value)} placeholder="Contenu..." rows={10} />
            <p className="text-xs text-muted-foreground">{form.content.length} caractères</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="url">URL</Label>
            <Input id="url" value={form.url} onChange={(e) => update('url', e.target.value)} placeholder="https://example.com" />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => navigate('/posts')}>Annuler</Button>
        <Button onClick={handleSave} disabled={saving}>
          <Save className="h-4 w-4 mr-2" />
          {saving ? 'Enregistrement...' : 'Enregistrer'}
        </Button>
      </div>
    </div>
  );
}
