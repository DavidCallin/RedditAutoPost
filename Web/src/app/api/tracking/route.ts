import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const watches = await prisma.subredditWatch.findMany({
    where: { userId: session.user.id, active: true },
    include: {
      subreddit: { select: { id: true, name: true, subscribers: true } },
      snapshots: { orderBy: { checkedAt: 'desc' }, take: 30 },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(watches);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await req.json();
  const { subredditName } = body;

  if (!subredditName || typeof subredditName !== 'string') {
    return NextResponse.json({ error: 'subredditName est requis' }, { status: 400 });
  }

  const name = subredditName.replace(/^r\//, '').trim().toLowerCase();
  if (!name) {
    return NextResponse.json({ error: 'Nom de subreddit invalide' }, { status: 400 });
  }

  let subreddit = await prisma.subreddit.findUnique({ where: { name } });
  if (!subreddit) {
    subreddit = await prisma.subreddit.create({ data: { name } });
  }

  const existing = await prisma.subredditWatch.findUnique({
    where: { subredditId_userId: { subredditId: subreddit.id, userId: session.user.id } },
  });

  if (existing) {
    if (existing.active) {
      return NextResponse.json({ error: 'Ce subreddit est déjà suivi' }, { status: 409 });
    }
    const reactivated = await prisma.subredditWatch.update({
      where: { id: existing.id },
      data: { active: true },
      include: { subreddit: { select: { id: true, name: true, subscribers: true } } },
    });
    return NextResponse.json(reactivated, { status: 200 });
  }

  const watch = await prisma.subredditWatch.create({
    data: {
      subredditId: subreddit.id,
      userId: session.user.id,
    },
    include: { subreddit: { select: { id: true, name: true, subscribers: true } } },
  });

  return NextResponse.json(watch, { status: 201 });
}
