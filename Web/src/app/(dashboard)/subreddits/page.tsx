import { prisma } from '@/lib/db';
import { auth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';

export default async function SubredditsPage() {
  const session = await auth();
  if (!session) redirect('/login');

  const subreddits = await prisma.subreddit.findMany({ orderBy: { subscribers: 'desc' }, take: 100 });

  return (
    <div className="space-y-6 w-full">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Subreddits</h2>
        <p className="text-muted-foreground">{subreddits.length} subreddit{subreddits.length !== 1 ? 's' : ''} enregistré{subreddits.length !== 1 ? 's' : ''}</p>
      </div>

      {subreddits.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            Aucun subreddit. Lancez une recherche depuis une campagne.
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-lg border">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th className="text-left p-3 font-medium">Subreddit</th>
                <th className="text-right p-3 font-medium">Abonnés</th>
                <th className="text-left p-3 font-medium">Type</th>
                <th className="text-left p-3 font-medium">Accessibilité</th>
              </tr>
            </thead>
            <tbody>
              {subreddits.map((s) => (
                <tr key={s.id} className="border-b last:border-0">
                  <td className="p-3 font-medium">r/{s.name}</td>
                  <td className="p-3 text-right">{s.subscribers?.toLocaleString() || '-'}</td>
                  <td className="p-3">{s.postType}</td>
                  <td className="p-3">{s.accessibility}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
