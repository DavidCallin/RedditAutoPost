import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { listerDossier } from '@/lib/media';

/** Contenu d'un dossier de la bibliothèque de photos du serveur (?dossier=chemin/relatif) */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const dossier = new URL(req.url).searchParams.get('dossier') || '';
  const contenu = await listerDossier(dossier);
  if (!contenu) return NextResponse.json({ error: 'Dossier introuvable' }, { status: 404 });
  return NextResponse.json(contenu);
}
