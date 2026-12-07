import { prisma } from '@/lib/db';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default async function HistoryPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const [reports, publications, logs] = await Promise.all([
    prisma.report.findMany({
      where: { campaign: { userId: session.user.id } },
      include: { campaign: { select: { name: true, status: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.publication.findMany({
      where: {
        campaign: { userId: session.user.id },
        status: { in: ['published', 'failed', 'skipped', 'running'] },
      },
      include: {
        campaign: { select: { name: true } },
        subreddit: { select: { name: true } },
        account: { select: { username: true } },
      },
      orderBy: { executedAt: 'desc' },
      take: 100,
    }),
    prisma.executionLog.findMany({
      where: {
        campaign: { userId: session.user.id },
        level: 'error',
      },
      include: { campaign: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
  ]);

  const pubStatusLabels: Record<string, string> = {
    published: 'Publié', failed: 'Échoué', skipped: 'Ignoré', running: 'En cours',
  };
  const pubStatusVariants: Record<string, 'success' | 'destructive' | 'secondary' | 'default'> = {
    published: 'success', failed: 'destructive', skipped: 'secondary', running: 'default',
  };
  const campaignStatusLabels: Record<string, string> = {
    completed: 'Terminée', failed: 'Échouée', completed_with_errors: 'Erreurs', cancelled: 'Annulée', running: 'En cours', draft: 'Brouillon',
  };
  const campaignStatusVariants: Record<string, 'success' | 'destructive' | 'warning' | 'secondary' | 'default'> = {
    completed: 'success', failed: 'destructive', completed_with_errors: 'warning', cancelled: 'secondary', running: 'default',
  };

  return (
    <div className="space-y-8 w-full">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Historique</h2>
        <p className="text-muted-foreground">{reports.length} rapport{reports.length !== 1 ? 's' : ''} · {publications.length} publication{publications.length !== 1 ? 's' : ''}</p>
      </div>

      {/* Rapports de campagne */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold">Rapports de campagne</h3>
        {reports.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              Aucun rapport. Lancez une campagne pour générer un rapport.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reports.map((r) => (
              <Card key={r.id} className={r.error ? 'border-destructive/50' : ''}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium">{r.campaign.name}</CardTitle>
                    <Badge variant={campaignStatusVariants[r.campaign.status] || 'secondary'}>
                      {campaignStatusLabels[r.campaign.status] || r.campaign.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {new Date(r.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                  </p>
                </CardHeader>
                <CardContent className="space-y-2">
                  {r.error ? (
                    <div className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                      {r.error}
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div>
                        <p className="text-lg font-bold text-green-600 dark:text-green-400">{r.totalSucceeded}</p>
                        <p className="text-[11px] text-muted-foreground">Réussi</p>
                      </div>
                      <div>
                        <p className="text-lg font-bold text-red-600 dark:text-red-400">{r.totalFailed}</p>
                        <p className="text-[11px] text-muted-foreground">Échoué</p>
                      </div>
                      <div>
                        <p className="text-lg font-bold text-muted-foreground">{r.totalSkipped}</p>
                        <p className="text-[11px] text-muted-foreground">Ignoré</p>
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {r.totalSelected} subreddit{r.totalSelected !== 1 ? 's' : ''} ciblé{r.totalSelected !== 1 ? 's' : ''}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Logs d'erreur */}
      {logs.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">Erreurs récentes</h3>
          <div className="rounded-lg border border-destructive/30">
            <div className="max-h-64 overflow-auto">
              {logs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 p-3 border-b last:border-0 text-sm">
                  <Badge variant="destructive" className="shrink-0 mt-0.5">erreur</Badge>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground">
                      {log.campaign?.name || 'Campagne inconnue'} · {new Date(log.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                    </p>
                    <p className="text-sm text-destructive break-words">{log.message}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Publications individuelles */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold">Publications</h3>
        {publications.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              Aucune publication dans l'historique.
            </CardContent>
          </Card>
        ) : (
          <div className="rounded-lg border overflow-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50">
                <tr>
                  <th className="text-left p-3 font-medium">Campagne</th>
                  <th className="text-left p-3 font-medium">Subreddit</th>
                  <th className="text-left p-3 font-medium">Compte</th>
                  <th className="text-left p-3 font-medium">Statut</th>
                  <th className="text-left p-3 font-medium">Date</th>
                  <th className="text-left p-3 font-medium">Erreur</th>
                </tr>
              </thead>
              <tbody>
                {publications.map((p) => (
                  <tr key={p.id} className="border-b last:border-0">
                    <td className="p-3 font-medium">{p.campaign.name}</td>
                    <td className="p-3">r/{p.subreddit.name}</td>
                    <td className="p-3">u/{p.account.username}</td>
                    <td className="p-3">
                      <Badge variant={pubStatusVariants[p.status] || 'secondary'}>
                        {pubStatusLabels[p.status] || p.status}
                      </Badge>
                    </td>
                    <td className="p-3 text-muted-foreground whitespace-nowrap">
                      {p.executedAt ? new Date(p.executedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                    </td>
                    <td className="p-3 text-xs text-destructive max-w-xs break-words">{p.error || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
