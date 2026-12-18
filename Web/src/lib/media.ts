import path from 'path';
import os from 'os';
import fs from 'fs';
import { prisma } from '@/lib/db';

/**
 * Bibliothèque de photos sur le serveur : un dossier (paramètre media.libraryDir, ~/photos
 * par défaut) dont on peut parcourir les sous-dossiers et choisir une image à publier.
 */

export const UPLOADS_DIR = path.join(process.cwd(), 'uploads', 'campaigns');
export const DOSSIER_PHOTOS_DEFAUT = '~/photos';

const EXTENSIONS: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

function developper(dossier: string): string {
  const d = dossier.trim();
  if (d === '~') return os.homedir();
  if (d.startsWith('~/')) return path.join(os.homedir(), d.slice(2));
  return path.resolve(d);
}

/** Dossier racine de la bibliothèque (chemin absolu) */
export async function dossierPhotos(): Promise<string> {
  const v = (await prisma.setting.findUnique({ where: { key: 'media.libraryDir' } }))?.value || '';
  return developper(v || DOSSIER_PHOTOS_DEFAUT);
}

export function typeImage(fichier: string): string | null {
  return EXTENSIONS[path.extname(fichier).toLowerCase()] ?? null;
}

/** Le chemin est-il dans ce dossier (sans en sortir par .. ni par lien symbolique) ? */
function dansDossier(chemin: string, racine: string): boolean {
  try {
    const reel = fs.realpathSync(chemin);
    const base = fs.realpathSync(racine);
    return reel === base || reel.startsWith(base + path.sep);
  } catch {
    return false;
  }
}

/**
 * Chemin absolu d'un élément de la bibliothèque à partir de son chemin relatif,
 * ou null s'il sort de la bibliothèque ou n'existe pas.
 */
export async function resoudreDansBibliotheque(relatif: string): Promise<{ racine: string; chemin: string } | null> {
  const racine = await dossierPhotos();
  const chemin = path.resolve(racine, '.' + path.sep + (relatif || ''));
  if (!dansDossier(chemin, racine)) return null;
  return { racine, chemin };
}

/**
 * Image utilisable pour une publication : envoyée par l'application (uploads) ou
 * présente dans la bibliothèque du serveur. Jamais un autre fichier du serveur.
 */
export async function imageAutorisee(chemin: string): Promise<boolean> {
  if (!chemin || !typeImage(chemin) || !fs.existsSync(chemin)) return false;
  if (!fs.statSync(chemin).isFile()) return false;
  return dansDossier(chemin, UPLOADS_DIR) || dansDossier(chemin, await dossierPhotos());
}

export interface ContenuDossier {
  racine: string;
  /** Chemin relatif du dossier affiché ('' = racine) */
  dossier: string;
  existe: boolean;
  dossiers: Array<{ nom: string; chemin: string; images: number }>;
  images: Array<{ nom: string; chemin: string; absolu: string; taille: number; modifie: number }>;
}

export async function listerDossier(relatif: string): Promise<ContenuDossier | null> {
  const racine = await dossierPhotos();
  if (!fs.existsSync(racine)) return { racine, dossier: '', existe: false, dossiers: [], images: [] };
  const r = await resoudreDansBibliotheque(relatif);
  if (!r || !fs.statSync(r.chemin).isDirectory()) return null;

  const rel = path.relative(fs.realpathSync(racine), fs.realpathSync(r.chemin));
  const contenu: ContenuDossier = { racine, dossier: rel, existe: true, dossiers: [], images: [] };
  for (const e of fs.readdirSync(r.chemin, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const absolu = path.join(r.chemin, e.name);
    const cheminRel = path.join(rel, e.name);
    if (e.isDirectory()) {
      let images = 0;
      try {
        images = fs.readdirSync(absolu, { withFileTypes: true })
          .filter(f => f.isFile() && !f.name.startsWith('.') && typeImage(f.name)).length;
      } catch {}
      contenu.dossiers.push({ nom: e.name, chemin: cheminRel, images });
    } else if (e.isFile() && typeImage(e.name)) {
      const st = fs.statSync(absolu);
      contenu.images.push({ nom: e.name, chemin: cheminRel, absolu, taille: st.size, modifie: st.mtimeMs });
    }
  }
  const tri = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  contenu.dossiers.sort((a, b) => tri.compare(a.nom, b.nom));
  contenu.images.sort((a, b) => tri.compare(a.nom, b.nom));
  return contenu;
}
