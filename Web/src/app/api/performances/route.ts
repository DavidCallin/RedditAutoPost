import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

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

  return NextResponse.json(publications);
}
