import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const schedules = await prisma.schedule.findMany({
    where: { campaign: { userId: session.user.id } },
    include: { campaign: { select: { id: true, name: true, title: true, status: true } } },
    orderBy: { scheduledAt: 'asc' },
    take: 100,
  });
  return NextResponse.json(schedules);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await req.json();
  const { campaignId, scheduledAt, timezone } = body;

  if (!campaignId || !scheduledAt) {
    return NextResponse.json({ error: 'campaignId et scheduledAt sont requis' }, { status: 400 });
  }

  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, userId: session.user.id, deletedAt: null },
  });
  if (!campaign) {
    return NextResponse.json({ error: 'Campagne introuvable' }, { status: 404 });
  }

  const scheduledDate = new Date(scheduledAt);
  if (scheduledDate <= new Date()) {
    return NextResponse.json({ error: 'La date de programmation doit être dans le futur' }, { status: 400 });
  }

  const schedule = await prisma.schedule.create({
    data: {
      campaignId,
      scheduledAt: scheduledDate,
      timezone: timezone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      status: 'pending',
    },
  });

  await prisma.campaign.update({
    where: { id: campaignId },
    data: { status: 'scheduled', mode: 'automatic', scheduledAt: scheduledDate },
  });

  await prisma.executionLog.create({
    data: {
      campaignId,
      userId: session.user.id,
      level: 'info',
      event: 'schedule:created',
      message: `Campagne "${campaign.name}" programmée pour le ${scheduledDate.toLocaleString('fr-FR')}`,
    },
  });

  return NextResponse.json(schedule, { status: 201 });
}
