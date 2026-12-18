'use client';

import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, Globe, RefreshCw, LogIn, Send, ChevronDown, ChevronUp } from 'lucide-react';
import { resoudreCta, DEFAULT_CTA_TEMPLATE } from '@/lib/cta';

type Account = {
  id: string;
  username: string;
  status: string;
  lastConnected: string | null;
  ctaText: string;
  telegramUrl: string;
  telegramUsername: string;
};

type CtaForm = { ctaText: string; telegramUrl: string; telegramUsername: string };

/** Paramètres CTA d'un compte : nom d'utilisateur et lien Telegram, texte du CTA */
function CtaSettings({ account, onSaved }: { account: Account; onSaved: () => void }) {
  const [form, setForm] = useState<CtaForm>({
    ctaText: account.ctaText || '',
    telegramUrl: account.telegramUrl || '',
    telegramUsername: account.telegramUsername || '',
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const modifie = form.ctaText !== (account.ctaText || '')
    || form.telegramUrl !== (account.telegramUrl || '')
    || form.telegramUsername !== (account.telegramUsername || '');
  const apercu = resoudreCta(form);

  function set<K extends keyof CtaForm>(k: K, v: string) {
    setForm(f => ({ ...f, [k]: v }));
    setMsg(null);
  }

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch('/api/accounts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: account.id, ...form }),
      });
      const data = await res.json();
      if (!res.ok) setMsg({ ok: false, text: data.error || 'Erreur' });
      else {
        setMsg({ ok: true, text: 'Enregistré' });
        onSaved();
      }
    } catch {
      setMsg({ ok: false, text: 'Erreur réseau' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 border-t pt-3">
      <div className="grid grid-cols-1 gap-2">
        <label className="text-xs font-medium">Nom d&apos;utilisateur Telegram
          <Input value={form.telegramUsername} onChange={e => set('telegramUsername', e.target.value)} placeholder="@MonCompte" className="mt-1" />
        </label>
        <label className="text-xs font-medium">Lien Telegram
          <Input value={form.telegramUrl} onChange={e => set('telegramUrl', e.target.value)} placeholder="https://t.me/MonCompte (déduit du nom si vide)" className="mt-1" />
        </label>
        <label className="text-xs font-medium">Texte du CTA
          <textarea
            value={form.ctaText}
            onChange={e => set('ctaText', e.target.value)}
            rows={3}
            placeholder={DEFAULT_CTA_TEMPLATE}
            className="mt-1 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Variables : <code>{'{telegram_username}'}</code>, <code>{'{telegram_url}'}</code>. Vide = texte par défaut ci-dessus.
        </p>
      </div>
      <div className="rounded-md bg-muted p-2 text-xs">
        <span className="font-medium">Aperçu : </span>
        {apercu ? <span className="whitespace-pre-wrap">{apercu}</span> : <span className="text-muted-foreground">aucun CTA (renseignez au moins le Telegram)</span>}
      </div>
      <div className="flex items-center gap-3">
        <Button size="sm" onClick={save} disabled={saving || !modifie}>{saving ? 'Enregistrement…' : 'Enregistrer'}</Button>
        {msg && <span className={`text-xs ${msg.ok ? 'text-green-600' : 'text-destructive'}`}>{msg.text}</span>}
      </div>
    </div>
  );
}

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isPending, startTransition] = useTransition();
  const [actionMsg, setActionMsg] = useState('');
  const [ctaOuvert, setCtaOuvert] = useState<string | null>(null);

  async function load() {
    const res = await fetch('/api/accounts');
    if (res.ok) setAccounts(await res.json());
  }

  useEffect(() => { load(); }, []);

  async function handleCreate() {
    if (!username.trim()) return;
    await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username.trim() }),
    });
    setUsername('');
    await load();
  }

  async function handleDelete(id: string) {
    if (!confirm('Supprimer ce compte ?')) return;
    await fetch('/api/accounts', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    await load();
  }

  async function handleConnect(id: string) {
    setActionMsg('Ouverture du navigateur...');
    startTransition(async () => {
      try {
        const res = await fetch(`/api/accounts/${id}/connect`, { method: 'POST' });
        const data = await res.json();
        setActionMsg(data.message || data.error || 'Erreur');
        setTimeout(() => { load(); setActionMsg(''); }, 3000);
      } catch {
        setActionMsg('Erreur de connexion');
      }
    });
  }

  async function handleAutoConnect(id: string) {
    const account = accounts.find(a => a.id === id);
    if (!account) return;
    const pwd = prompt(`Mot de passe Reddit pour u/${account.username} :\n(utilisé une seule fois pour la connexion, jamais enregistré)`);
    if (!pwd) return;
    setActionMsg('Connexion automatique en cours...');
    startTransition(async () => {
      try {
        const res = await fetch(`/api/accounts/${id}/connect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: pwd }),
        });
        const data = await res.json();
        setActionMsg(data.message || data.error || 'Erreur');
        await load();
        setTimeout(() => setActionMsg(''), 5000);
      } catch {
        setActionMsg('Erreur de connexion automatique');
      }
    });
  }

  async function handleCheck(id: string) {
    setActionMsg('Vérification de la session...');
    startTransition(async () => {
      try {
        const res = await fetch(`/api/accounts/${id}/check`, { method: 'POST' });
        const data = await res.json();
        setActionMsg(data.connected ? 'Session active' : 'Session expirée ou déconnecté');
        await load();
        setTimeout(() => setActionMsg(''), 3000);
      } catch {
        setActionMsg('Erreur de vérification');
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Comptes Reddit</h2>
          <p className="text-muted-foreground">{accounts.length} compte{accounts.length !== 1 ? 's' : ''}</p>
        </div>
      </div>

      {actionMsg && (
        <div className="bg-primary/10 text-primary text-sm p-3 rounded-md">{actionMsg}</div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Ajouter un compte</CardTitle>
          <CardDescription>Entrez le nom d'utilisateur Reddit</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex gap-3">
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Nom d'utilisateur Reddit"
              className="max-w-xs"
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
            />
            <Button onClick={handleCreate} disabled={!username.trim()}>
              <Plus className="h-4 w-4 mr-2" />Ajouter
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="text-sm text-muted-foreground bg-muted rounded-md p-4 space-y-1">
        <p><strong>Connexion auto :</strong> entrez le mot de passe Reddit quand demandé — il est utilisé une seule fois pour la connexion et jamais enregistré. La session est conservée dans le profil Chrome.</p>
        <p><strong>Navigateur :</strong> ouvre Chrome visible pour connexion manuelle (uniquement en local, pas sur un serveur).</p>
      </div>

      {accounts.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Aucun compte Reddit enregistré.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {accounts.map((a) => (
            <Card key={a.id}>
              <CardContent className="pt-6 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium text-lg">u/{a.username}</p>
                    <Badge variant={a.status === 'connected' ? 'success' : 'secondary'} className="mt-1">
                      {a.status === 'connected' ? 'Connecté' : 'Déconnecté'}
                    </Badge>
                    {a.lastConnected && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Dernière connexion : {new Date(a.lastConnected).toLocaleDateString('fr-FR')}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <Button variant="outline" size="sm" onClick={() => handleAutoConnect(a.id)} disabled={isPending}>
                    <LogIn className="h-3 w-3 mr-1" />
                    Connexion auto
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleConnect(a.id)} disabled={isPending}>
                    <Globe className="h-3 w-3 mr-1" />
                    Navigateur
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => handleCheck(a.id)} disabled={isPending}>
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Vérifier
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleDelete(a.id)}>
                    <Trash2 className="h-3 w-3 mr-1 text-destructive" />
                    Supprimer
                  </Button>
                </div>
                <button
                  type="button"
                  onClick={() => setCtaOuvert(ctaOuvert === a.id ? null : a.id)}
                  className="flex w-full items-center justify-between text-sm font-medium hover:text-primary"
                  aria-expanded={ctaOuvert === a.id}
                >
                  <span className="flex items-center gap-2">
                    <Send className="h-3 w-3" />
                    CTA &amp; Telegram
                    {a.telegramUsername || a.telegramUrl
                      ? <Badge variant="secondary" className="font-normal">{a.telegramUsername ? (a.telegramUsername.startsWith('@') ? a.telegramUsername : `@${a.telegramUsername}`) : 'lien configuré'}</Badge>
                      : <span className="text-xs font-normal text-muted-foreground">non configuré</span>}
                  </span>
                  {ctaOuvert === a.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {ctaOuvert === a.id && <CtaSettings key={a.id} account={a} onSaved={load} />}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
