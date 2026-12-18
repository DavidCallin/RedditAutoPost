import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getCampaignProgress } from '@/lib/automation/campaign-runner';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  const campaign = await prisma.campaign.findFirst({
    where: { id, userId: session.user.id, deletedAt: null },
  });

  if (!campaign) return NextResponse.json({ error: 'Campagne introuvable' }, { status: 404 });

  const progress = await getCampaignProgress(id);
  const vncUrl = progress.attente
    ? (await prisma.setting.findUnique({ where: { key: 'app.vncUrl' } }))?.value || null
    : null;
  return NextResponse.json({ ...progress, vncUrl });
}
