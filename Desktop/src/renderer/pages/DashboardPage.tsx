import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Badge } from '@renderer/components/ui/badge';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS, CAMPAIGN_STATUS_LABELS } from '@shared/constants/index';
import type { DashboardStats, ExecutionLog } from '@shared/types/index';
import {
  Megaphone,
  CheckCircle,
  XCircle,
  Clock,
  Search,
  Users,
  Plus,
  FileText,
} from 'lucide-react';

export function DashboardPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<ExecutionLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const [statsData, logsData] = await Promise.all([
          ipc<DashboardStats>(IPC_CHANNELS.DASHBOARD_STATS),
          ipc<ExecutionLog[]>(IPC_CHANNELS.DASHBOARD_RECENT),
        ]);
        setStats(statsData);
        setRecentLogs(logsData);
      } catch (err) {
        console.error('Dashboard load error:', err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-muted-foreground">Chargement...</div>;
  }

  const statCards = [
    { label: 'Campagnes', value: stats?.totalCampaigns ?? 0, icon: Megaphone, color: 'text-blue-600' },
    { label: 'Publiées', value: stats?.totalPublished ?? 0, icon: CheckCircle, color: 'text-green-600' },
    { label: 'Échouées', value: stats?.totalFailed ?? 0, icon: XCircle, color: 'text-red-600' },
    { label: 'En attente', value: stats?.totalPending ?? 0, icon: Clock, color: 'text-yellow-600' },
    { label: 'Subreddits', value: stats?.totalSubreddits ?? 0, icon: Search, color: 'text-purple-600' },
    { label: 'Comptes', value: stats?.totalAccounts ?? 0, icon: Users, color: 'text-indigo-600' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Tableau de bord</h2>
          <p className="text-muted-foreground">Vue d'ensemble de votre activité Reddit</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => navigate('/campaigns/new')}>
            <Plus className="h-4 w-4 mr-2" />
            Nouvelle campagne
          </Button>
          <Button variant="outline" onClick={() => navigate('/posts/new')}>
            <FileText className="h-4 w-4 mr-2" />
            Nouvelle publication
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {statCards.map(({ label, value, icon: Icon, color }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{label}</CardTitle>
              <Icon className={`h-4 w-4 ${color}`} />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Activité récente</CardTitle>
        </CardHeader>
        <CardContent>
          {recentLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">
              Aucune activité récente. Commencez par créer une campagne.
            </p>
          ) : (
            <div className="space-y-2">
              {recentLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="flex items-center gap-3 py-2 border-b last:border-0">
                  <Badge variant={log.level === 'error' ? 'destructive' : log.level === 'warn' ? 'warning' : 'secondary'}>
                    {log.level}
                  </Badge>
                  <span className="text-sm flex-1">{log.message}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString('fr-FR')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Actions rapides</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <Button variant="outline" className="justify-start" onClick={() => navigate('/campaigns/new')}>
              <Megaphone className="h-4 w-4 mr-2" />
              Créer une campagne
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => navigate('/posts/new')}>
              <FileText className="h-4 w-4 mr-2" />
              Créer une publication
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => navigate('/subreddits')}>
              <Search className="h-4 w-4 mr-2" />
              Rechercher des subreddits
            </Button>
            <Button variant="outline" className="justify-start" onClick={() => navigate('/accounts')}>
              <Users className="h-4 w-4 mr-2" />
              Gérer les comptes
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
