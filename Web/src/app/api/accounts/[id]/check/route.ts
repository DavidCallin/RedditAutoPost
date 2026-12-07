import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { checkRedditSession } from '@/lib/automation/browser';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  const account = await prisma.redditAccount.findFirst({
    where: { id, userId: session.user.id },
  });

  if (!account) return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });

  try {
    const isConnected = await checkRedditSession(account.username);
    return NextResponse.json({ connected: isConnected, status: isConnected ? 'connected' : 'disconnected' });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
