import { imageAutorisee } from '@/lib/media';
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const campaigns = await prisma.campaign.findMany({
    where: { userId: session.user.id, deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return NextResponse.json(campaigns);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await req.json();
  const { name, description, accountId, title, content, url, imagePath, nsfw, ctaText, ctaMode, mode, subredditIds } = body;

  if (!name || typeof name !== 'string') {
    return NextResponse.json({ error: 'Le nom est requis' }, { status: 400 });
  }

  if (!Array.isArray(subredditIds) || subredditIds.length === 0) {
    return NextResponse.json({ error: 'Sélectionnez au moins un subreddit' }, { status: 400 });
  }

  // Image : envoyée par l'application ou prise dans la bibliothèque du serveur, rien d'autre
  if (imagePath && !(await imageAutorisee(String(imagePath)))) {
    return NextResponse.json({ error: 'Image introuvable sur le serveur : choisissez-la à nouveau' }, { status: 400 });
  }

  const campaign = await prisma.campaign.create({
    data: {
      name: name.trim(),
      description: description || '',
      title: title || '',
      content: content || '',
      url: typeof url === 'string' ? url.trim() : '',
      imagePath: imagePath || '',
      nsfw: nsfw === true,
      ctaText: typeof ctaText === 'string' ? ctaText.slice(0, 10000) : '',
      ctaMode: ['auto', 'body', 'comment', 'none'].includes(ctaMode) ? ctaMode : 'auto',
      mode: mode === 'automatic' ? 'automatic' : 'manual',
      accountId: accountId || null,
      userId: session.user.id,
    },
  });

  await prisma.campaignSubreddit.createMany({
    data: subredditIds.map((subId: string) => ({
      campaignId: campaign.id,
      subredditId: subId,
      selected: true,
    })),
  });

  return NextResponse.json(campaign, { status: 201 });
}

export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await req.json();
  if (!id) return NextResponse.json({ error: 'ID requis' }, { status: 400 });

  await prisma.campaign.updateMany({
    where: { id, userId: session.user.id },
    data: { deletedAt: new Date() },
  });
  return NextResponse.json({ ok: true });
}
