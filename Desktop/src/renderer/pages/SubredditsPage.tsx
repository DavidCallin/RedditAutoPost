import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Badge } from '@renderer/components/ui/badge';
import { Input } from '@renderer/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@renderer/components/ui/table';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { Subreddit } from '@shared/types/index';
import { Search, Trash2, ExternalLink } from 'lucide-react';

export function SubredditsPage() {
  const [subreddits, setSubreddits] = useState<Subreddit[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const result = await ipc<{ items: Subreddit[]; total: number }>(
        IPC_CHANNELS.SUBREDDITS_LIST,
        { page, pageSize: 20, search: search || undefined }
      );
      setSubreddits(result.items);
      setTotal(result.total);
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [page, search]);

  async function handleDelete(id: string) {
    if (!confirm('Supprimer ce subreddit de la base locale ?')) return;
    try {
      await ipc(IPC_CHANNELS.SUBREDDITS_DELETE, id);
      showToast({ title: 'Subreddit supprimé' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Subreddits</h2>
          <p className="text-muted-foreground">{total} communauté{total !== 1 ? 's' : ''} enregistrée{total !== 1 ? 's' : ''}</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recherche de subreddits</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-4">
            La recherche de subreddits s'effectue depuis une campagne. Les résultats trouvés sont enregistrés ici.
            Vous pouvez aussi lancer une recherche depuis le formulaire de campagne.
          </p>
        </CardContent>
      </Card>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Filtrer par nom..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="pl-9" />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement...</div>
          ) : subreddits.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              {search ? 'Aucun subreddit trouvé' : 'Aucun subreddit enregistré. Lancez une recherche depuis une campagne.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nom</TableHead>
                  <TableHead>Abonnés</TableHead>
                  <TableHead>Type de post</TableHead>
                  <TableHead>Accessibilité</TableHead>
                  <TableHead>Dernière vérification</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {subreddits.map((sub) => (
                  <TableRow key={sub.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        r/{sub.name}
                        <a
                          href={`https://www.reddit.com/r/${sub.name}/`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-muted-foreground hover:text-foreground"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </TableCell>
                    <TableCell>{sub.subscribers?.toLocaleString('fr-FR') ?? '—'}</TableCell>
                    <TableCell><Badge variant="outline">{sub.postType}</Badge></TableCell>
                    <TableCell><Badge variant={sub.accessibility === 'public' ? 'success' : 'secondary'}>{sub.accessibility}</Badge></TableCell>
                    <TableCell>{sub.lastChecked ? new Date(sub.lastChecked).toLocaleDateString('fr-FR') : '—'}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => handleDelete(sub.id)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {total > 20 && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Page {page} sur {Math.ceil(total / 20)}</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Précédent</Button>
            <Button variant="outline" size="sm" disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>Suivant</Button>
          </div>
        </div>
      )}
    </div>
  );
}
