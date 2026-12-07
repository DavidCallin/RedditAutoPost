import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Badge } from '@renderer/components/ui/badge';
import { Input } from '@renderer/components/ui/input';
import { Label } from '@renderer/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@renderer/components/ui/dialog';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { RedditAccount } from '@shared/types/index';
import { Plus, Trash2, Globe, RefreshCw, LogOut } from 'lucide-react';

function statusVariant(status: string): 'success' | 'destructive' | 'warning' | 'secondary' {
  switch (status) {
    case 'connected': return 'success';
    case 'expired': return 'warning';
    case 'disconnected': return 'destructive';
    default: return 'secondary';
  }
}

const statusLabels: Record<string, string> = {
  connected: 'Connecté',
  disconnected: 'Déconnecté',
  expired: 'Session expirée',
  unknown: 'Inconnu',
};

export function AccountsPage() {
  const [accounts, setAccounts] = useState<RedditAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [creating, setCreating] = useState(false);

  async function load() {
    setLoading(true);
    try {
      setAccounts(await ipc<RedditAccount[]>(IPC_CHANNELS.ACCOUNTS_LIST));
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function handleCreate() {
    if (!newUsername.trim()) return;
    setCreating(true);
    try {
      await ipc(IPC_CHANNELS.ACCOUNTS_CREATE, { username: newUsername.trim() });
      showToast({ title: 'Compte ajouté' });
      setDialogOpen(false);
      setNewUsername('');
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Supprimer ce compte ? Le profil Chrome sera conservé.')) return;
    try {
      await ipc(IPC_CHANNELS.ACCOUNTS_DELETE, id);
      showToast({ title: 'Compte supprimé' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  async function handleOpenBrowser(id: string) {
    try {
      await ipc(IPC_CHANNELS.ACCOUNTS_OPEN_BROWSER, id);
      showToast({ title: 'Navigateur ouvert', description: 'Connectez-vous à Reddit dans la fenêtre Chrome.' });
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  async function handleCheckSession(id: string) {
    try {
      await ipc(IPC_CHANNELS.ACCOUNTS_CHECK_SESSION, id);
      showToast({ title: 'Session vérifiée' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Comptes Reddit</h2>
          <p className="text-muted-foreground">{accounts.length} compte{accounts.length !== 1 ? 's' : ''} enregistré{accounts.length !== 1 ? 's' : ''}</p>
        </div>
        <Button onClick={() => setDialogOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Ajouter un compte
        </Button>
      </div>

      <div className="text-sm text-muted-foreground bg-muted rounded-md p-4">
        Chaque compte utilise un profil Chrome distinct. La connexion initiale est manuelle :
        ouvrez le navigateur, connectez-vous à Reddit, puis fermez la fenêtre.
        La session est conservée dans le profil. Les mots de passe ne sont jamais enregistrés.
      </div>

      {loading ? (
        <div className="text-center text-muted-foreground py-8">Chargement...</div>
      ) : accounts.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            Aucun compte Reddit enregistré. Ajoutez votre premier compte.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {accounts.map((account) => (
            <Card key={account.id}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">u/{account.username}</CardTitle>
                  <Badge variant={statusVariant(account.status)}>
                    {statusLabels[account.status] || account.status}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="text-sm text-muted-foreground space-y-1">
                  <p>Dernière connexion : {account.lastConnected ? new Date(account.lastConnected).toLocaleString('fr-FR') : 'Jamais'}</p>
                  <p>Dernière utilisation : {account.lastUsed ? new Date(account.lastUsed).toLocaleString('fr-FR') : 'Jamais'}</p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <Button variant="outline" size="sm" onClick={() => handleOpenBrowser(account.id)}>
                    <Globe className="h-3 w-3 mr-1" />
                    Ouvrir le navigateur
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => handleCheckSession(account.id)}>
                    <RefreshCw className="h-3 w-3 mr-1" />
                    Vérifier la session
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => handleDelete(account.id)}>
                    <Trash2 className="h-3 w-3 mr-1 text-destructive" />
                    Supprimer
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajouter un compte Reddit</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Nom d'utilisateur Reddit</Label>
              <Input id="username" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="MonCompteReddit" onKeyDown={(e) => e.key === 'Enter' && handleCreate()} />
            </div>
            <p className="text-sm text-muted-foreground">
              Un profil Chrome distinct sera créé. Vous devrez vous connecter manuellement lors de la première utilisation.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annuler</Button>
            <Button onClick={handleCreate} disabled={creating || !newUsername.trim()}>
              {creating ? 'Création...' : 'Ajouter'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
