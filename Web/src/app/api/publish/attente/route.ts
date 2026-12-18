import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { lirePublicationRapide } from '@/lib/automation/manual-wait';

/** État d'une publication rapide en cours : action manuelle attendue (image, CAPTCHA) ? */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const id = new URL(req.url).searchParams.get('id') || '';
  const pub = lirePublicationRapide(id, session.user.id);
  const attente = pub?.attente ?? null;
  const vncUrl = attente
    ? (await prisma.setting.findUnique({ where: { key: 'app.vncUrl' } }))?.value || null
    : null;
  return NextResponse.json({ running: !!pub, attente, vncUrl });
}

/** { id, action: 'continuer' | 'annuler' } */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const { id, action } = (await req.json().catch(() => ({}))) as { id?: string; action?: string };
  const pub = lirePublicationRapide(id || '', session.user.id);
  if (!pub) return NextResponse.json({ error: 'Publication introuvable ou terminée' }, { status: 404 });

  if (action === 'annuler') {
    pub.cancel = true;
  } else if (action === 'continuer') {
    if (!pub.attente) return NextResponse.json({ error: 'Aucune action en attente' }, { status: 409 });
    pub.continuer = true;
  } else {
    return NextResponse.json({ error: 'Action inconnue' }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
