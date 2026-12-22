import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { reprendreCompte } from '@/lib/automation/protection';

/** Reprise d'un compte mis en pause après des retraits par Reddit. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  if (!(await reprendreCompte(id, session.user.id))) {
    return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });
  }
  await prisma.executionLog.create({
    data: { userId: session.user.id, level: 'info', event: 'account:resumed', message: 'Compte repris manuellement après une pause.' },
  });
  return NextResponse.json({ ok: true });
}
