'use client';

import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Plus, Trash2, Globe, RefreshCw, LogIn } from 'lucide-react';

type Account = {
  id: string;
  username: string;
  status: string;
  lastConnected: string | null;
};

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isPending, startTransition] = useTransition();
  const [actionMsg, setActionMsg] = useState('');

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
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
