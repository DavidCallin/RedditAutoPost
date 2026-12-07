import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Badge } from '@renderer/components/ui/badge';
import { Input } from '@renderer/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@renderer/components/ui/table';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { Post } from '@shared/types/index';
import { Plus, Pencil, Copy, Trash2, Search } from 'lucide-react';

export function PostsPage() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<Post[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const result = await ipc<{ items: Post[]; total: number }>(
        IPC_CHANNELS.POSTS_LIST,
        { page, pageSize: 20, search: search || undefined }
      );
      setPosts(result.items);
      setTotal(result.total);
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [page, search]);

  async function handleDelete(id: string) {
    if (!confirm('Supprimer cette publication ?')) return;
    try {
      await ipc(IPC_CHANNELS.POSTS_DELETE, id);
      showToast({ title: 'Publication supprimée' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  async function handleDuplicate(id: string) {
    try {
      await ipc(IPC_CHANNELS.POSTS_DUPLICATE, id);
      showToast({ title: 'Publication dupliquée' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Publications</h2>
          <p className="text-muted-foreground">{total} publication{total !== 1 ? 's' : ''} et brouillons</p>
        </div>
        <Button onClick={() => navigate('/publish')}>
          <Plus className="h-4 w-4 mr-2" />
          Nouvelle publication
        </Button>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Rechercher..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="pl-9" />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement...</div>
          ) : posts.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              {search ? 'Aucune publication trouvée' : 'Aucune publication. Créez votre première publication.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nom</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Titre</TableHead>
                  <TableHead>Créée le</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {posts.map((post) => (
                  <TableRow key={post.id} className="cursor-pointer" onClick={() => navigate(`/posts/${post.id}`)}>
                    <TableCell className="font-medium">{post.name}</TableCell>
                    <TableCell><Badge variant="outline">{post.type}</Badge></TableCell>
                    <TableCell>
                      {post.isDraft ? <Badge variant="secondary">Brouillon</Badge> : post.isTemplate ? <Badge variant="outline">Modèle</Badge> : <Badge variant="success">Prêt</Badge>}
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate">{post.title}</TableCell>
                    <TableCell>{new Date(post.createdAt).toLocaleDateString('fr-FR')}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" onClick={() => navigate(`/posts/${post.id}`)}><Pencil className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDuplicate(post.id)}><Copy className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDelete(post.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
