import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { lireGardeFous, quotaCompte } from '@/lib/automation/protection';
import { estJeune } from '@/lib/garde-fous';

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const accounts = await prisma.redditAccount.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: 'desc' },
  });
  // Garde-fous : compte jeune et quota de posts sur 24 h
  const g = await lireGardeFous();
  const enrichis = await Promise.all(accounts.map(async a => {
    const jeune = (a.healthState === 'ok' || a.healthState === 'young') && estJeune(a, g);
    return { ...a, jeune, quota: await quotaCompte(a.id, jeune, g) };
  }));
  return NextResponse.json(enrichis);
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { username } = await req.json();
  if (!username || typeof username !== 'string') {
    return NextResponse.json({ error: 'Nom d\'utilisateur requis' }, { status: 400 });
  }

  // Paramètres avancés : nombre maximum de comptes par utilisateur (vide = pas de limite)
  const max = parseInt((await prisma.setting.findUnique({ where: { key: 'security.maxAccountsPerUser' } }))?.value || '', 10);
  if (Number.isFinite(max) && max > 0 && await prisma.redditAccount.count({ where: { userId: session.user.id } }) >= max) {
    return NextResponse.json({ error: `Limite de ${max} comptes Reddit atteinte (Paramètres avancés)` }, { status: 409 });
  }

  const account = await prisma.redditAccount.create({
    data: { username: username.trim(), userId: session.user.id },
  });
  return NextResponse.json(account, { status: 201 });
}

export async function DELETE(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id } = await req.json();
  if (!id) return NextResponse.json({ error: 'ID requis' }, { status: 400 });

  await prisma.redditAccount.deleteMany({
    where: { id, userId: session.user.id },
  });
  return NextResponse.json({ ok: true });
}

/** Paramètres CTA d'un compte : texte du CTA, lien et nom d'utilisateur Telegram */
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id, ctaText, telegramUrl, telegramUsername } = await req.json();
  if (!id) return NextResponse.json({ error: 'ID requis' }, { status: 400 });

  const texte = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
  const url = texte(telegramUrl, 500);
  if (url && !/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(url)) {
    return NextResponse.json({ error: 'Lien Telegram invalide (ex. https://t.me/MonCompte)' }, { status: 400 });
  }
  const username = texte(telegramUsername, 100);
  if (username && !/^@?[A-Za-z0-9_]{3,64}$/.test(username)) {
    return NextResponse.json({ error: 'Nom d\'utilisateur Telegram invalide (lettres, chiffres, _)' }, { status: 400 });
  }

  const res = await prisma.redditAccount.updateMany({
    where: { id, userId: session.user.id },
    data: {
      ctaText: texte(ctaText, 10000),
      telegramUrl: url,
      telegramUsername: username,
    },
  });
  if (res.count === 0) return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });

  const account = await prisma.redditAccount.findUnique({ where: { id } });
  return NextResponse.json(account);
}
