import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { closeBrowser } from '@/lib/automation/browser-registry';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  const closed = await closeBrowser(id);

  if (!closed) return NextResponse.json({ error: 'Navigateur introuvable' }, { status: 404 });
  return NextResponse.json({ message: 'Navigateur fermé' });
}
