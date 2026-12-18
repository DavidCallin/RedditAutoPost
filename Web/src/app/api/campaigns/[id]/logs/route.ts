import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;

  const campaign = await prisma.campaign.findFirst({
    where: { id, userId: session.user.id },
    select: {
      id: true, name: true, status: true, title: true, content: true, url: true, nsfw: true, ctaText: true, ctaMode: true, mode: true,
      createdAt: true, updatedAt: true,
      account: { select: { username: true } },
      subreddits: {
        where: { selected: true },
        include: { subreddit: { select: { name: true } } },
      },
    },
  });

  if (!campaign) return NextResponse.json({ error: 'Campagne introuvable' }, { status: 404 });

  const logs = await prisma.executionLog.findMany({
    where: { campaignId: id },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, level: true, event: true, message: true, metadata: true, createdAt: true,
      publication: {
        select: {
          id: true, status: true, publishedUrl: true, error: true, screenshotPath: true, executedAt: true,
          subreddit: { select: { name: true } },
        },
      },
    },
  });

  const publications = await prisma.publication.findMany({
    where: { campaignId: id },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, status: true, publishedUrl: true, error: true, screenshotPath: true,
      executedAt: true, createdAt: true,
      subreddit: { select: { name: true } },
    },
  });

  const report = await prisma.report.findFirst({
    where: { campaignId: id },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json({ campaign, logs, publications, report });
}
