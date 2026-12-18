import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { continuerCampagne } from '@/lib/automation/campaign-runner';

/** Bouton « Continuer » : l'action manuelle demandée (image, CAPTCHA) a été faite dans Chrome. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  const campaign = await prisma.campaign.findFirst({
    where: { id, userId: session.user.id, deletedAt: null },
    select: { id: true },
  });
  if (!campaign) return NextResponse.json({ error: 'Campagne introuvable' }, { status: 404 });

  if (!continuerCampagne(id)) {
    return NextResponse.json({ error: 'Aucune action en attente pour cette campagne' }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
