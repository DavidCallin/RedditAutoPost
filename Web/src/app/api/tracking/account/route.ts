import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { lireCompteTrackingMemorise, memoriserCompteTracking } from '@/lib/automation/tracking-account';

/** Compte Reddit mémorisé pour le tracking */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  return NextResponse.json({ accountId: await lireCompteTrackingMemorise(session.user.id) });
}

export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { accountId } = await req.json();
  if (!accountId || typeof accountId !== 'string') return NextResponse.json({ error: 'accountId requis' }, { status: 400 });

  const account = await prisma.redditAccount.findFirst({ where: { id: accountId, userId: session.user.id } });
  if (!account) return NextResponse.json({ error: 'Compte Reddit introuvable' }, { status: 404 });

  await memoriserCompteTracking(session.user.id, account.id);
  return NextResponse.json({ accountId: account.id });
}
