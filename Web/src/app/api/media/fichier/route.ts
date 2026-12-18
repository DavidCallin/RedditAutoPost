import { NextResponse } from 'next/server';
import fs from 'fs';
import { auth } from '@/lib/auth';
import { imageAutorisee, resoudreDansBibliotheque, typeImage } from '@/lib/media';

/**
 * Affiche une image : ?chemin= (relatif à la bibliothèque) ou ?absolu= (image déjà choisie,
 * envoyée par l'application ou dans la bibliothèque). Aucun autre fichier du serveur.
 */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const params = new URL(req.url).searchParams;
  let fichier: string | null = null;
  if (params.has('absolu')) {
    const absolu = params.get('absolu') || '';
    if (await imageAutorisee(absolu)) fichier = absolu;
  } else {
    const r = await resoudreDansBibliotheque(params.get('chemin') || '');
    if (r && typeImage(r.chemin) && fs.statSync(r.chemin).isFile()) fichier = r.chemin;
  }
  if (!fichier) return NextResponse.json({ error: 'Image introuvable' }, { status: 404 });

  return new Response(new Uint8Array(fs.readFileSync(fichier)), {
    headers: {
      'Content-Type': typeImage(fichier)!,
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
