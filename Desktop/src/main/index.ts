import { app, BrowserWindow, Menu, Tray, nativeImage, shell, dialog } from 'electron';
import path from 'path';
import { demarrerServeur, dossierDonnees, fichierJournal, EMAIL_LOCAL, type Serveur } from './serveur.js';

/**
 * Version Desktop : lance la version Web en local (serveur embarqué, base SQLite locale, Chrome de la machine)
 * et l'affiche dans une fenêtre, avec connexion automatique et icône dans la barre des tâches.
 */

// Même dossier de données en développement et une fois empaquetée (RPA_DONNEES : autre dossier, pour essayer)
app.setPath('userData', process.env.RPA_DONNEES || path.join(app.getPath('appData'), 'reddit-post-assistant'));

let fenetre: BrowserWindow | null = null;
let tray: Tray | null = null;
let serveur: Serveur | null = null;
let enTrainDeQuitter = false;
let tentativesConnexion = 0;

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

app.on('second-instance', () => montrerFenetre());

function pageAttente(titre: string, detail = '', erreur = false): string {
  const echapper = (t: string) => t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Reddit Post Assistant</title>
<style>
  body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;
       background:#0f172a;color:#e2e8f0}
  main{max-width:46rem;padding:2rem;text-align:center}
  h1{font-size:1.25rem;font-weight:600;color:${erreur ? '#fca5a5' : '#e2e8f0'}}
  pre{text-align:left;white-space:pre-wrap;background:#1e293b;padding:1rem;border-radius:.5rem;font-size:.8rem;
      max-height:50vh;overflow:auto}
  .roue{width:2rem;height:2rem;margin:0 auto 1rem;border:3px solid #334155;border-top-color:#f97316;border-radius:50%;
        animation:t 1s linear infinite}
  @keyframes t{to{transform:rotate(360deg)}}
</style></head><body><main>
  ${erreur ? '' : '<div class="roue"></div>'}
  <h1>${echapper(titre)}</h1>
  ${detail ? `<pre>${echapper(detail)}</pre>` : ''}
</main></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

/** Connexion de l'utilisateur local, depuis la page de connexion (les cookies restent dans la fenêtre) */
async function connexionAutomatique(f: BrowserWindow, s: Serveur) {
  const script = `(async () => {
    const { csrfToken } = await fetch('/api/auth/csrf').then(r => r.json());
    const corps = new URLSearchParams({
      csrfToken, email: ${JSON.stringify(EMAIL_LOCAL)}, password: ${JSON.stringify(s.motDePasse)}, callbackUrl: '/',
    });
    await fetch('/api/auth/callback/credentials', { method: 'POST', body: corps, redirect: 'manual' });
  })()`;
  await f.webContents.executeJavaScript(script);
  await f.loadURL(`${s.url}/`);
}

function brancherServeur(f: BrowserWindow, s: Serveur) {
  // Next redirige parfois vers « localhost » : même serveur, mais d'autres cookies pour le navigateur
  const port = new URL(s.url).port;
  f.webContents.session.webRequest.onBeforeRequest({ urls: [`http://localhost:${port}/*`] }, (details, rappel) => {
    rappel({ redirectURL: details.url.replace(`http://localhost:${port}`, s.url) });
  });

  f.webContents.on('did-finish-load', () => {
    const adresse = f.webContents.getURL();
    if (!adresse.startsWith(s.url)) return;
    if (new URL(adresse).pathname !== '/login') {
      tentativesConnexion = 0;
      return;
    }
    // Deux essais au plus : sinon on laisse la page de connexion
    if (tentativesConnexion >= 2) return;
    tentativesConnexion++;
    connexionAutomatique(f, s).catch(e => console.error('Connexion automatique :', e));
  });

  // Liens externes (Reddit, Telegram…) dans le navigateur habituel
  f.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(s.url)) return { action: 'allow' };
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  f.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(s.url) && /^https?:\/\//.test(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
}

function creerFenetre(): BrowserWindow {
  const f = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Reddit Post Assistant',
    backgroundColor: '#0f172a',
    icon: iconeApp(),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
    show: false,
  });
  f.once('ready-to-show', () => f.show());
  f.on('close', e => {
    // La fermeture garde l'app dans la barre des tâches : les campagnes continuent
    if (!enTrainDeQuitter) {
      e.preventDefault();
      f.hide();
    }
  });
  f.on('closed', () => {
    fenetre = null;
  });
  return f;
}

function montrerFenetre() {
  if (!fenetre) {
    fenetre = creerFenetre();
    if (serveur) {
      brancherServeur(fenetre, serveur);
      fenetre.loadURL(`${serveur.url}/`);
    }
  }
  if (fenetre.isMinimized()) fenetre.restore();
  fenetre.show();
  fenetre.focus();
}

/** Petit rond orange, dessiné ici pour ne dépendre d'aucun fichier d'icône */
function iconeApp(taille = 64) {
  const pixels = Buffer.alloc(taille * taille * 4);
  const c = (taille - 1) / 2;
  for (let y = 0; y < taille; y++) {
    for (let x = 0; x < taille; x++) {
      const d = Math.hypot(x - c, y - c);
      const alpha = Math.max(0, Math.min(1, taille / 2 - d));
      const i = (y * taille + x) * 4;
      // BGRA
      pixels[i] = 0x16;
      pixels[i + 1] = 0x73;
      pixels[i + 2] = 0xf9;
      pixels[i + 3] = Math.round(alpha * 255);
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: taille, height: taille });
}

function quitter() {
  enTrainDeQuitter = true;
  app.quit();
}

function creerMenus() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: 'Fichier',
      submenu: [
        { label: 'Ouvrir le dossier des données', click: () => shell.openPath(dossierDonnees()) },
        { label: 'Ouvrir le journal du serveur', click: () => shell.openPath(fichierJournal()) },
        { type: 'separator' },
        { label: 'Quitter', accelerator: 'CmdOrCtrl+Q', click: quitter },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { role: 'reload', label: 'Recharger' },
        { role: 'toggleDevTools', label: 'Outils de développement' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Taille normale' },
        { role: 'zoomIn', label: 'Agrandir' },
        { role: 'zoomOut', label: 'Réduire' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Plein écran' },
      ],
    },
  ]));

  tray = new Tray(iconeApp(32));
  tray.setToolTip('Reddit Post Assistant');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Ouvrir Reddit Post Assistant', click: montrerFenetre },
    { type: 'separator' },
    { label: 'Quitter', click: quitter },
  ]));
  tray.on('click', montrerFenetre);
}

async function demarrer() {
  creerMenus();
  fenetre = creerFenetre();
  await fenetre.loadURL(pageAttente('Démarrage de Reddit Post Assistant…'));
  try {
    serveur = await demarrerServeur();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(message);
    await fenetre?.loadURL(pageAttente('Impossible de démarrer', `${message}\n\nJournal : ${fichierJournal()}`, true));
    fenetre?.show();
    return;
  }
  if (!fenetre) fenetre = creerFenetre();
  brancherServeur(fenetre, serveur);
  await fenetre.loadURL(`${serveur.url}/`);
}

app.whenReady().then(() => {
  demarrer().catch(e => dialog.showErrorBox('Reddit Post Assistant', String(e)));
});

app.on('before-quit', () => {
  enTrainDeQuitter = true;
  serveur?.arreter();
});

// Arrêt demandé par le système (fermeture de session, kill) : arrêter aussi le serveur
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, quitter);

app.on('window-all-closed', () => {
  // L'app reste dans la barre des tâches
});

app.on('activate', montrerFenetre);
