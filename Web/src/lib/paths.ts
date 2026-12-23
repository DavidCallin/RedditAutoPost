import path from 'path';

/**
 * Dossier où l'app écrit ses fichiers (images envoyées, captures d'écran).
 * Par défaut le dossier de l'app ; la version Desktop le place dans le dossier utilisateur (APP_DATA_DIR).
 */
export const DOSSIER_DONNEES = process.env.APP_DATA_DIR || process.cwd();
export const UPLOADS_DIR = path.join(DOSSIER_DONNEES, 'uploads', 'campaigns');
export const SCREENSHOTS_DIR = path.join(DOSSIER_DONNEES, 'public', 'screenshots');
