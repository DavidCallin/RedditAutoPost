import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;

  const watch = await prisma.subredditWatch.findFirst({
    where: { id, userId: session.user.id },
  });

  if (!watch) {
    return NextResponse.json({ error: 'Suivi introuvable' }, { status: 404 });
  }

  await prisma.subredditWatch.update({
    where: { id },
    data: { active: false },
  });

  return NextResponse.json({ success: true });
}
