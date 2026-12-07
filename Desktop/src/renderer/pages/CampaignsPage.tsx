import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Badge } from '@renderer/components/ui/badge';
import { Input } from '@renderer/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@renderer/components/ui/table';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS, CAMPAIGN_STATUS_LABELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { Campaign } from '@shared/types/index';
import { Plus, Pencil, Copy, Trash2, Search } from 'lucide-react';

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'outline' {
  switch (status) {
    case 'completed': return 'success';
    case 'running': case 'searching': return 'default';
    case 'failed': case 'completed_with_errors': case 'cancelled': return 'destructive';
    case 'scheduled': case 'awaiting_validation': return 'warning';
    default: return 'secondary';
  }
}

export function CampaignsPage() {
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const result = await ipc<{ items: Campaign[]; total: number }>(
        IPC_CHANNELS.CAMPAIGNS_LIST,
        { page, pageSize: 20, search: search || undefined }
      );
      setCampaigns(result.items);
      setTotal(result.total);
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [page, search]);

  async function handleDelete(id: string) {
    if (!confirm('Supprimer cette campagne ?')) return;
    try {
      await ipc(IPC_CHANNELS.CAMPAIGNS_DELETE, id);
      showToast({ title: 'Campagne supprimée' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  async function handleDuplicate(id: string) {
    try {
      await ipc(IPC_CHANNELS.CAMPAIGNS_DUPLICATE, id);
      showToast({ title: 'Campagne dupliquée' });
      load();
    } catch (err) {
      showToast({ title: 'Erreur', description: String(err), variant: 'destructive' });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Campagnes</h2>
          <p className="text-muted-foreground">{total} campagne{total !== 1 ? 's' : ''}</p>
        </div>
        <Button onClick={() => navigate('/campaigns/new')}>
          <Plus className="h-4 w-4 mr-2" />
          Nouvelle campagne
        </Button>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Rechercher..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement...</div>
          ) : campaigns.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              {search ? 'Aucune campagne trouvée' : 'Aucune campagne. Créez votre première campagne.'}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nom</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead>Cible</TableHead>
                  <TableHead>Créée le</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map((campaign) => (
                  <TableRow key={campaign.id} className="cursor-pointer" onClick={() => navigate(`/campaigns/${campaign.id}`)}>
                    <TableCell className="font-medium">{campaign.name}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(campaign.status)}>
                        {CAMPAIGN_STATUS_LABELS[campaign.status] || campaign.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{campaign.mode === 'automatic' ? 'Auto' : 'Manuel'}</TableCell>
                    <TableCell>{campaign.targetCount} subreddits</TableCell>
                    <TableCell>{new Date(campaign.createdAt).toLocaleDateString('fr-FR')}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" onClick={() => navigate(`/campaigns/${campaign.id}`)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDuplicate(campaign.id)}>
                          <Copy className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDelete(campaign.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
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
          <span className="text-sm text-muted-foreground">
            Page {page} sur {Math.ceil(total / 20)}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Précédent
            </Button>
            <Button variant="outline" size="sm" disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>
              Suivant
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
