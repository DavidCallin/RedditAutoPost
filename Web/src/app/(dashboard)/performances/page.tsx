import { prisma } from '@/lib/db';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowUp, MessageCircle, TrendingUp, Clock, ExternalLink } from 'lucide-react';

export default async function PerformancesPage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const publications = await prisma.publication.findMany({
    where: {
      campaign: { userId: session.user.id },
      status: 'published',
      publishedUrl: { not: '' },
    },
    include: {
      campaign: { select: { name: true } },
      subreddit: { select: { name: true } },
      account: { select: { username: true } },
      trackers: { orderBy: { checkedAt: 'asc' } },
    },
    orderBy: { executedAt: 'desc' },
    take: 100,
  });

  const tracked = publications.filter(p => p.trackers.length > 0);
  const pending = publications.filter(p => p.trackers.length === 0);

  const totalScore = tracked.reduce((sum, p) => {
    const latest = p.trackers[p.trackers.length - 1];
    return sum + (latest?.score ?? 0);
  }, 0);
  const totalComments = tracked.reduce((sum, p) => {
    const latest = p.trackers[p.trackers.length - 1];
    return sum + (latest?.numComments ?? 0);
  }, 0);
  const avgRatio = tracked.length > 0
    ? tracked.reduce((sum, p) => {
        const latest = p.trackers[p.trackers.length - 1];
        return sum + (latest?.upvoteRatio ?? 0);
      }, 0) / tracked.length
    : 0;

  const checkLabels: Record<string, string> = { '1h': '1h', '6h': '6h', '24h': '24h' };

  return (
    <div className="space-y-8 w-full">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Performances</h2>
        <p className="text-muted-foreground">
          Suivi automatique des posts publiés — statistiques récupérées à 1h, 6h et 24h après publication
        </p>
      </div>

      {/* Stats globales */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-green-100 dark:bg-green-900/30">
                <ArrowUp className="h-5 w-5 text-green-600 dark:text-green-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{totalScore}</p>
                <p className="text-xs text-muted-foreground">Score total</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-900/30">
                <MessageCircle className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{totalComments}</p>
                <p className="text-xs text-muted-foreground">Commentaires total</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-purple-100 dark:bg-purple-900/30">
                <TrendingUp className="h-5 w-5 text-purple-600 dark:text-purple-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{(avgRatio * 100).toFixed(0)}%</p>
                <p className="text-xs text-muted-foreground">Ratio upvote moyen</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-orange-100 dark:bg-orange-900/30">
                <Clock className="h-5 w-5 text-orange-600 dark:text-orange-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{tracked.length}<span className="text-sm font-normal text-muted-foreground">/{publications.length}</span></p>
                <p className="text-xs text-muted-foreground">Posts suivis</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Posts suivis */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold">Posts avec statistiques</h3>
        {tracked.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              Aucun post suivi pour le moment. Les statistiques sont récupérées automatiquement 1h, 6h et 24h après la publication.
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
                  <th className="text-left p-3 font-medium">Date</th>
                  <th className="text-right p-3 font-medium">Score</th>
                  <th className="text-right p-3 font-medium">Commentaires</th>
                  <th className="text-right p-3 font-medium">Ratio</th>
                  <th className="text-center p-3 font-medium">Vérifications</th>
                  <th className="text-center p-3 font-medium">Lien</th>
                </tr>
              </thead>
              <tbody>
                {tracked.map((p) => {
                  const latest = p.trackers[p.trackers.length - 1];
                  const checks = p.trackers.map(t => t.checkType);
                  const ratioColor = (latest?.upvoteRatio ?? 0) >= 0.7
                    ? 'text-green-600 dark:text-green-400'
                    : (latest?.upvoteRatio ?? 0) >= 0.5
                      ? 'text-yellow-600 dark:text-yellow-400'
                      : 'text-red-600 dark:text-red-400';

                  return (
                    <tr key={p.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="p-3 font-medium">{p.campaign.name}</td>
                      <td className="p-3">r/{p.subreddit.name}</td>
                      <td className="p-3">u/{p.account.username}</td>
                      <td className="p-3 text-muted-foreground whitespace-nowrap">
                        {p.executedAt ? new Date(p.executedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                      </td>
                      <td className="p-3 text-right font-mono font-semibold">{latest?.score ?? 0}</td>
                      <td className="p-3 text-right font-mono">{latest?.numComments ?? 0}</td>
                      <td className={`p-3 text-right font-mono font-semibold ${ratioColor}`}>
                        {((latest?.upvoteRatio ?? 0) * 100).toFixed(0)}%
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex gap-1 justify-center">
                          {(['1h', '6h', '24h'] as const).map(ct => (
                            <span
                              key={ct}
                              className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                checks.includes(ct)
                                  ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              {checkLabels[ct]}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        {p.publishedUrl && (
                          <a
                            href={p.publishedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center text-primary hover:underline"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Évolution par post */}
      {tracked.filter(p => p.trackers.length > 1).length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">Évolution des performances</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tracked.filter(p => p.trackers.length > 1).map((p) => (
              <Card key={p.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">r/{p.subreddit.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">{p.campaign.name}</p>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {p.trackers.map((t) => (
                      <div key={t.id} className="flex items-center justify-between text-sm">
                        <Badge variant="secondary" className="text-[10px]">{checkLabels[t.checkType] || t.checkType}</Badge>
                        <div className="flex items-center gap-4 text-xs">
                          <span className="flex items-center gap-1">
                            <ArrowUp className="h-3 w-3 text-green-500" />
                            {t.score}
                          </span>
                          <span className="flex items-center gap-1">
                            <MessageCircle className="h-3 w-3 text-blue-500" />
                            {t.numComments}
                          </span>
                          <span className="text-muted-foreground">
                            {(t.upvoteRatio * 100).toFixed(0)}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Posts en attente de suivi */}
      {pending.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">En attente de suivi</h3>
          <p className="text-sm text-muted-foreground">
            Ces posts ont été publiés mais leurs statistiques n'ont pas encore été récupérées.
          </p>
          <div className="rounded-lg border overflow-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50">
                <tr>
                  <th className="text-left p-3 font-medium">Campagne</th>
                  <th className="text-left p-3 font-medium">Subreddit</th>
                  <th className="text-left p-3 font-medium">Publié le</th>
                  <th className="text-left p-3 font-medium">Première vérification</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((p) => {
                  const nextCheck = p.executedAt
                    ? new Date(new Date(p.executedAt).getTime() + 60 * 60 * 1000)
                    : null;
                  const isOverdue = nextCheck && nextCheck <= new Date();

                  return (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="p-3 font-medium">{p.campaign.name}</td>
                      <td className="p-3">r/{p.subreddit.name}</td>
                      <td className="p-3 text-muted-foreground whitespace-nowrap">
                        {p.executedAt ? new Date(p.executedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                      </td>
                      <td className="p-3">
                        {nextCheck ? (
                          isOverdue ? (
                            <Badge variant="warning">Prochaine vérification imminente</Badge>
                          ) : (
                            <span className="text-muted-foreground text-xs">
                              {nextCheck.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                            </span>
                          )
                        ) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
