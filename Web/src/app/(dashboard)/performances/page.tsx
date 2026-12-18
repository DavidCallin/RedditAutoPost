import { prisma } from '@/lib/db';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Sparkline } from '@/components/Sparkline';
import {
  ArrowUp, MessageCircle, TrendingUp, Clock, ExternalLink, AlertTriangle, ShieldAlert,
} from 'lucide-react';
import {
  CHECK_WINDOWS, REMOVED_STATES, STATE_LABELS, type PostState,
} from '@/lib/automation/post-tracker';

const STATE_VARIANTS: Record<PostState, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  live: 'success',
  locked: 'warning',
  removed_mod: 'destructive',
  removed_automod: 'destructive',
  removed_spam: 'destructive',
  deleted: 'secondary',
};

const CHECK_ORDER: string[] = CHECK_WINDOWS.map(w => w.type);

function isRemoved(state: string): boolean {
  return REMOVED_STATES.includes(state as PostState);
}

function formatDate(d: Date | null): string {
  return d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
}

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
      post: { select: { nsfw: true } },
      trackers: { orderBy: { checkedAt: 'asc' } },
    },
    orderBy: { executedAt: 'desc' },
    take: 200,
  });

  const tracked = publications.filter(p => p.trackers.length > 0);
  const pending = publications.filter(p => p.trackers.length === 0);
  const removed = tracked.filter(p => isRemoved(p.postState));
  const nsfwMissing = tracked.filter(p => p.post.nsfw && p.nsfwConfirmed === false);

  const latestOf = (p: typeof publications[number]) => p.trackers[p.trackers.length - 1];
  const totalScore = tracked.reduce((sum, p) => sum + (latestOf(p)?.score ?? 0), 0);
  const totalComments = tracked.reduce((sum, p) => sum + (latestOf(p)?.numComments ?? 0), 0);
  const avgRatio = tracked.length > 0
    ? tracked.reduce((sum, p) => sum + (latestOf(p)?.upvoteRatio ?? 0), 0) / tracked.length
    : 0;

  // Comparatif par subreddit
  const bySub = new Map<string, { posts: number; score: number; comments: number; removed: number }>();
  for (const p of tracked) {
    const s = bySub.get(p.subreddit.name) || { posts: 0, score: 0, comments: 0, removed: 0 };
    const latest = latestOf(p);
    s.posts++;
    s.score += latest?.score ?? 0;
    s.comments += latest?.numComments ?? 0;
    if (isRemoved(p.postState)) s.removed++;
    bySub.set(p.subreddit.name, s);
  }
  const subRows = [...bySub.entries()]
    .map(([name, s]) => ({
      name,
      posts: s.posts,
      avgScore: s.score / s.posts,
      avgComments: s.comments / s.posts,
      removedPct: (s.removed / s.posts) * 100,
    }))
    .sort((a, b) => b.avgScore - a.avgScore);

  return (
    <div className="space-y-8 w-full">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Performances</h2>
        <p className="text-muted-foreground">
          Suivi automatique des posts publiés : relevés à 15 min, 1h, 3h, 6h, 12h, 24h, 48h et 7 jours après publication
        </p>
      </div>

      {/* Alertes */}
      {removed.length > 0 && (
        <Card className="border-destructive/50">
          <CardContent className="pt-6 space-y-2">
            <div className="flex items-center gap-2 font-medium text-destructive">
              <ShieldAlert className="h-5 w-5" />
              {removed.length} post{removed.length > 1 ? 's' : ''} retiré{removed.length > 1 ? 's' : ''} ou supprimé{removed.length > 1 ? 's' : ''}
            </div>
            <ul className="text-sm space-y-1">
              {removed.slice(0, 10).map(p => (
                <li key={p.id} className="flex items-center gap-2 flex-wrap">
                  <Badge variant={STATE_VARIANTS[p.postState as PostState]} className="text-[10px]">
                    {STATE_LABELS[p.postState as PostState]}
                  </Badge>
                  <span className="font-medium">r/{p.subreddit.name}</span>
                  <span className="text-muted-foreground text-xs">{formatDate(p.executedAt)} · {p.campaign.name}</span>
                  <a href={p.publishedUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline text-xs inline-flex items-center gap-1">
                    <ExternalLink className="h-3 w-3" />Voir
                  </a>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Un post « Retiré (Reddit / spam) » reste souvent visible pour son auteur : seul l&apos;outil le voit retiré.
              Plusieurs retraits sur un même subreddit : relisez ses règles ou retirez-le de vos campagnes.
            </p>
          </CardContent>
        </Card>
      )}

      {nsfwMissing.length > 0 && (
        <Card className="border-amber-400/60">
          <CardContent className="pt-6 text-sm">
            <div className="flex items-center gap-2 font-medium text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              {nsfwMissing.length} post{nsfwMissing.length > 1 ? 's' : ''} prévu{nsfwMissing.length > 1 ? 's' : ''} NSFW mais non marqué{nsfwMissing.length > 1 ? 's' : ''} sur Reddit
            </div>
            <p className="text-muted-foreground mt-1">
              {nsfwMissing.map(p => `r/${p.subreddit.name}`).join(', ')} — ajoutez le tag NSFW à la main sur Reddit.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Stats globales */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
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
              <div className="p-2 rounded-lg bg-red-100 dark:bg-red-900/30">
                <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <p className="text-2xl font-bold">{removed.length}</p>
                <p className="text-xs text-muted-foreground">Posts retirés</p>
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
              Aucun post suivi pour le moment. Le premier relevé a lieu 15 minutes après la publication.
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
                  <th className="text-left p-3 font-medium">État</th>
                  <th className="text-center p-3 font-medium">NSFW</th>
                  <th className="text-right p-3 font-medium">Score</th>
                  <th className="text-right p-3 font-medium">Commentaires</th>
                  <th className="text-right p-3 font-medium">Ratio</th>
                  <th className="text-center p-3 font-medium">Évolution du score</th>
                  <th className="text-center p-3 font-medium">Lien</th>
                </tr>
              </thead>
              <tbody>
                {tracked.map((p) => {
                  const latest = latestOf(p);
                  const state = (p.postState || 'live') as PostState;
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
                      <td className="p-3 text-muted-foreground whitespace-nowrap">{formatDate(p.executedAt)}</td>
                      <td className="p-3">
                        <Badge variant={STATE_VARIANTS[state]} className="text-[10px] whitespace-nowrap">
                          {STATE_LABELS[state]}
                        </Badge>
                      </td>
                      <td className="p-3 text-center text-xs">
                        {p.nsfwConfirmed
                          ? <Badge variant="destructive" className="text-[10px]">NSFW</Badge>
                          : p.post.nsfw
                            ? <Badge variant="warning" className="text-[10px]">Manquant</Badge>
                            : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="p-3 text-right font-mono font-semibold">{latest?.score ?? 0}</td>
                      <td className="p-3 text-right font-mono">{latest?.numComments ?? 0}</td>
                      <td className={`p-3 text-right font-mono font-semibold ${ratioColor}`}>
                        {((latest?.upvoteRatio ?? 0) * 100).toFixed(0)}%
                      </td>
                      <td className="p-3 text-center text-primary">
                        <Sparkline points={p.trackers.map(t => ({ label: t.checkType, value: t.score }))} />
                      </td>
                      <td className="p-3 text-center">
                        <a
                          href={p.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center text-primary hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Comparatif par subreddit */}
      {subRows.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">Comparatif par subreddit</h3>
          <div className="rounded-lg border overflow-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50">
                <tr>
                  <th className="text-left p-3 font-medium">Subreddit</th>
                  <th className="text-right p-3 font-medium">Posts</th>
                  <th className="text-right p-3 font-medium">Score moyen</th>
                  <th className="text-right p-3 font-medium">Commentaires moyens</th>
                  <th className="text-right p-3 font-medium">Retirés</th>
                </tr>
              </thead>
              <tbody>
                {subRows.map(s => (
                  <tr key={s.name} className="border-b last:border-0">
                    <td className="p-3 font-medium">r/{s.name}</td>
                    <td className="p-3 text-right font-mono">{s.posts}</td>
                    <td className="p-3 text-right font-mono">{s.avgScore.toFixed(1)}</td>
                    <td className="p-3 text-right font-mono">{s.avgComments.toFixed(1)}</td>
                    <td className={`p-3 text-right font-mono ${s.removedPct > 0 ? 'text-red-600 dark:text-red-400 font-semibold' : ''}`}>
                      {s.removedPct.toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Évolution détaillée par post */}
      {tracked.filter(p => p.trackers.length > 1).length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">Évolution détaillée</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tracked.filter(p => p.trackers.length > 1).map((p) => (
              <Card key={p.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium">r/{p.subreddit.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">{p.campaign.name} · {formatDate(p.executedAt)}</p>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {[...p.trackers]
                      .sort((a, b) => CHECK_ORDER.indexOf(a.checkType) - CHECK_ORDER.indexOf(b.checkType))
                      .map((t) => (
                        <div key={t.id} className="flex items-center justify-between text-sm">
                          <Badge variant="secondary" className="text-[10px]">{t.checkType}</Badge>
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
                            {t.state && t.state !== 'live' && (
                              <Badge variant={STATE_VARIANTS[t.state as PostState] ?? 'secondary'} className="text-[10px]">
                                {STATE_LABELS[t.state as PostState] ?? t.state}
                              </Badge>
                            )}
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
            Ces posts ont été publiés mais leurs statistiques n&apos;ont pas encore été récupérées.
          </p>
          <div className="rounded-lg border overflow-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50">
                <tr>
                  <th className="text-left p-3 font-medium">Campagne</th>
                  <th className="text-left p-3 font-medium">Subreddit</th>
                  <th className="text-left p-3 font-medium">Publié le</th>
                  <th className="text-left p-3 font-medium">Premier relevé</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((p) => {
                  const nextCheck = p.executedAt
                    ? new Date(new Date(p.executedAt).getTime() + CHECK_WINDOWS[0].delayMs)
                    : null;
                  const isOverdue = nextCheck && nextCheck <= new Date();

                  return (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="p-3 font-medium">{p.campaign.name}</td>
                      <td className="p-3">r/{p.subreddit.name}</td>
                      <td className="p-3 text-muted-foreground whitespace-nowrap">{formatDate(p.executedAt)}</td>
                      <td className="p-3">
                        {nextCheck ? (
                          isOverdue ? (
                            <Badge variant="warning">Relevé imminent</Badge>
                          ) : (
                            <span className="text-muted-foreground text-xs">{formatDate(nextCheck)}</span>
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
