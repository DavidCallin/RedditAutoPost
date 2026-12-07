import { prisma } from '@/lib/db';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default async function QueuePage() {
  const session = await auth();
  if (!session?.user) redirect('/login');

  const publications = await prisma.publication.findMany({
    where: {
      campaign: { userId: session.user.id },
      status: { in: ['pending', 'running'] },
    },
    include: {
      campaign: { select: { name: true } },
      subreddit: { select: { name: true } },
      account: { select: { username: true } },
    },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });

  return (
    <div className="space-y-6 w-full">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">File d'attente</h2>
        <p className="text-muted-foreground">{publications.length} publication{publications.length !== 1 ? 's' : ''} en attente</p>
      </div>

      {publications.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Aucune publication en attente.
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-lg border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="text-left p-3 font-medium">Campagne</th>
                <th className="text-left p-3 font-medium">Subreddit</th>
                <th className="text-left p-3 font-medium">Compte</th>
                <th className="text-left p-3 font-medium">Statut</th>
                <th className="text-left p-3 font-medium">Programmé</th>
              </tr>
            </thead>
            <tbody>
              {publications.map((p) => (
                <tr key={p.id} className="border-b last:border-0">
                  <td className="p-3 font-medium">{p.campaign.name}</td>
                  <td className="p-3">r/{p.subreddit.name}</td>
                  <td className="p-3">u/{p.account.username}</td>
                  <td className="p-3">
                    <Badge variant={p.status === 'running' ? 'default' : 'secondary'}>
                      {p.status === 'running' ? 'En cours' : 'En attente'}
                    </Badge>
                  </td>
                  <td className="p-3 text-muted-foreground">
                    {p.scheduledAt ? new Date(p.scheduledAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
