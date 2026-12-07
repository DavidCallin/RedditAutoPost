import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Badge } from '@renderer/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@renderer/components/ui/table';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS, PUBLICATION_STATUS_LABELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { Publication } from '@shared/types/index';
import { RefreshCw, XCircle, ExternalLink } from 'lucide-react';

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline' {
  switch (status) {
    case 'published': return 'success';
    case 'running': return 'default';
    case 'failed': return 'destructive';
    case 'pending': return 'secondary';
    case 'manual_action_required': case 'verification_required': return 'warning';
    default: return 'outline';
  }
}

export function QueuePage() {
  const [queue, setQueue] = useState<Publication[]>([]);
  const [all, setAll] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'queue' | 'all'>('queue');

  async function load() {
    setLoading(true);
    try {
      const [queueData, allData] = await Promise.all([
        ipc<Publication[]>(IPC_CHANNELS.PUBLICATIONS_QUEUE),
        ipc<{ items: Publication[] }>(IPC_CHANNELS.PUBLICATIONS_LIST, { pageSize: 50 }),
      ]);
      setQueue(queueData);
      setAll(allData.items);
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function handleCancel(id: string) {
    try {
      await ipc(IPC_CHANNELS.PUBLICATIONS_CANCEL, id);
      showToast({ title: 'Publication annulée' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  const items = tab === 'queue' ? queue : all;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">File de publication</h2>
          <p className="text-muted-foreground">{queue.length} opération{queue.length !== 1 ? 's' : ''} en cours ou en attente</p>
        </div>
        <Button variant="outline" onClick={load}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Actualiser
        </Button>
      </div>

      <div className="flex gap-2">
        <Button variant={tab === 'queue' ? 'default' : 'outline'} size="sm" onClick={() => setTab('queue')}>File active</Button>
        <Button variant={tab === 'all' ? 'default' : 'outline'} size="sm" onClick={() => setTab('all')}>Toutes</Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement...</div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              {tab === 'queue' ? 'Aucune opération en cours.' : 'Aucune publication.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Campagne</TableHead>
                  <TableHead>Subreddit</TableHead>
                  <TableHead>Compte</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Date prévue</TableHead>
                  <TableHead>Résultat</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((pub) => (
                  <TableRow key={pub.id}>
                    <TableCell>{(pub.campaign as any)?.name || '—'}</TableCell>
                    <TableCell>r/{(pub.subreddit as any)?.name || '—'}</TableCell>
                    <TableCell>u/{(pub.account as any)?.username || '—'}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(pub.status)}>
                        {PUBLICATION_STATUS_LABELS[pub.status] || pub.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{pub.scheduledAt ? new Date(pub.scheduledAt).toLocaleString('fr-FR') : '—'}</TableCell>
                    <TableCell>
                      {pub.publishedUrl ? (
                        <a href={pub.publishedUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-primary hover:underline text-sm">
                          <ExternalLink className="h-3 w-3" /> Voir
                        </a>
                      ) : pub.error ? (
                        <span className="text-xs text-destructive">{pub.error.slice(0, 60)}</span>
                      ) : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      {['pending', 'running'].includes(pub.status) && (
                        <Button variant="ghost" size="icon" onClick={() => handleCancel(pub.id)}>
                          <XCircle className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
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
