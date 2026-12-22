import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { runCampaign, isCampaignRunning } from '@/lib/automation/campaign-runner';
import { blocageCompte } from '@/lib/automation/protection';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  const campaign = await prisma.campaign.findFirst({
    where: { id, userId: session.user.id, deletedAt: null },
  });

  if (!campaign) return NextResponse.json({ error: 'Campagne introuvable' }, { status: 404 });
  if (campaign.mode === 'quick') {
    return NextResponse.json({ error: 'Cette campagne regroupe les publications rapides : elle ne se lance pas.' }, { status: 400 });
  }
  if (isCampaignRunning(id)) return NextResponse.json({ error: 'Campagne déjà en cours' }, { status: 409 });

  // Compte en pause (retraits par Reddit), en shadowban ou suspendu : ne pas lancer
  if (campaign.accountId) {
    const compte = await prisma.redditAccount.findUnique({ where: { id: campaign.accountId } });
    const bloque = compte && blocageCompte(compte);
    if (bloque) return NextResponse.json({ error: bloque }, { status: 409 });
  }

  runCampaign(id, session.user.id).catch(() => {});

  return NextResponse.json({ message: 'Campagne lancée' });
}
