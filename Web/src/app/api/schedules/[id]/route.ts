import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;

  const schedule = await prisma.schedule.findFirst({
    where: { id, campaign: { userId: session.user.id } },
    include: { campaign: { select: { id: true, name: true } } },
  });

  if (!schedule) {
    return NextResponse.json({ error: 'Programmation introuvable' }, { status: 404 });
  }

  if (schedule.status !== 'pending') {
    return NextResponse.json({ error: 'Seules les programmations en attente peuvent être annulées' }, { status: 400 });
  }

  await prisma.schedule.update({
    where: { id },
    data: { status: 'cancelled' },
  });

  const otherPending = await prisma.schedule.count({
    where: { campaignId: schedule.campaignId, status: 'pending', id: { not: id } },
  });
  if (otherPending === 0) {
    await prisma.campaign.update({
      where: { id: schedule.campaignId },
      data: { status: 'draft', scheduledAt: null },
    });
  }

  await prisma.executionLog.create({
    data: {
      campaignId: schedule.campaignId,
      userId: session.user.id,
      level: 'info',
      event: 'schedule:cancelled',
      message: `Programmation annulée pour "${schedule.campaign.name}"`,
    },
  });

  return NextResponse.json({ ok: true });
}
