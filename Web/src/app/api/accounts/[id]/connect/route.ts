import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { openBrowserForLogin } from '@/lib/automation/browser';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await params;
  const account = await prisma.redditAccount.findFirst({
    where: { id, userId: session.user.id },
  });

  if (!account) return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });

  let password: string | undefined;
  try {
    const body = await req.json();
    password = body?.password;
  } catch {
    // pas de body JSON = connexion manuelle (navigateur visible)
  }

  try {
    await openBrowserForLogin(account.username, password);
    if (password) {
      return NextResponse.json({ message: 'Connexion automatique réussie.' });
    }
    return NextResponse.json({ message: 'Navigateur ouvert. Connectez-vous à Reddit puis fermez la fenêtre.' });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
