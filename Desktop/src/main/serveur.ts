import { app } from 'electron';
import { spawn, type ChildProcess } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import net from 'net';
import path from 'path';

/**
 * Serveur de la version Web embarqué : Electron le lance en mode Node (pas de Node à installer),
 * avec une base SQLite et des fichiers dans le dossier utilisateur de l'app.
 */

export const EMAIL_LOCAL = 'bureau@reddit-assistant.local';
const PORT_PREFERE = 47821;

interface ConfigLocale {
  /** Signe les sessions : stable pour rester connecté d'un lancement à l'autre */
  authSecret: string;
  /** Mot de passe de l'utilisateur local, utilisé seulement par la connexion automatique */
  motDePasseLocal: string;
  /** Empreinte du schéma déjà appliqué à la base */
  schemaApplique?: string;
}

export interface Serveur {
  url: string;
  motDePasse: string;
  arreter: () => void;
}

export const dossierDonnees = () => app.getPath('userData');
export const fichierJournal = () => path.join(dossierDonnees(), 'logs', 'serveur.log');
const fichierBase = () => path.join(dossierDonnees(), 'reddit-assistant.db');
const fichierConfig = () => path.join(dossierDonnees(), 'desktop.json');

/** Version Web préparée par « npm run build:web » (dans les ressources une fois empaquetée) */
export function dossierWeb(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(app.getAppPath(), 'web-dist');
}

function ecrireConfig(c: ConfigLocale) {
  fs.mkdirSync(dossierDonnees(), { recursive: true });
  fs.writeFileSync(fichierConfig(), JSON.stringify(c, null, 2), { mode: 0o600 });
}

function lireConfig(): ConfigLocale {
  try {
    const c = JSON.parse(fs.readFileSync(fichierConfig(), 'utf8')) as ConfigLocale;
    if (c.authSecret && c.motDePasseLocal) return c;
  } catch { /* première ouverture */ }
  const c: ConfigLocale = {
    authSecret: crypto.randomBytes(32).toString('hex'),
    motDePasseLocal: crypto.randomBytes(24).toString('hex'),
  };
  ecrireConfig(c);
  return c;
}

function ouvrirJournal(): fs.WriteStream {
  const f = fichierJournal();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  // Un journal par lancement, l'ancien est gardé à côté
  if (fs.existsSync(f)) fs.renameSync(f, `${f}.1`);
  return fs.createWriteStream(f, { flags: 'a' });
}

/** Lance un script avec le Node intégré à Electron */
function lancerNode(
  script: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, journal: fs.WriteStream,
  sortie?: string[], entreeReliee = false,
): ChildProcess {
  const enfant = spawn(process.execPath, [script, ...args], {
    cwd,
    env: { ...process.env, ...env, ELECTRON_RUN_AS_NODE: '1' },
    // Entrée reliée : le serveur s'arrête quand elle se ferme, donc quand l'app se ferme
    stdio: [entreeReliee ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  const noter = (d: Buffer) => {
    journal.write(d);
    if (sortie) {
      sortie.push(d.toString());
      if (sortie.length > 200) sortie.shift();
    }
  };
  enfant.stdout?.on('data', noter);
  enfant.stderr?.on('data', noter);
  return enfant;
}

function executer(script: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, journal: fs.WriteStream): Promise<{ code: number; sortie: string }> {
  return new Promise((resolve, reject) => {
    const sortie: string[] = [];
    const enfant = lancerNode(script, args, cwd, env, journal, sortie);
    enfant.on('error', reject);
    enfant.on('exit', code => resolve({ code: code ?? 1, sortie: sortie.join('') }));
  });
}

const fin = (texte: string, lignes = 15) => texte.trim().split('\n').slice(-lignes).join('\n');

function portLibre(port: number): Promise<number> {
  return new Promise(resolve => {
    const s = net.createServer();
    s.once('error', () => {
      // Port pris : on laisse le système en choisir un
      const s2 = net.createServer();
      s2.listen(0, '127.0.0.1', () => {
        const p = (s2.address() as net.AddressInfo).port;
        s2.close(() => resolve(p));
      });
    });
    s.listen(port, '127.0.0.1', () => s.close(() => resolve(port)));
  });
}

/** Met la base au niveau du schéma de la version Web (prisma db push), seulement s'il a changé */
async function synchroniserBase(web: string, env: NodeJS.ProcessEnv, config: ConfigLocale, journal: fs.WriteStream) {
  const schema = path.join(web, 'prisma', 'schema.prisma');
  const empreinte = crypto.createHash('sha256').update(fs.readFileSync(schema)).digest('hex');
  if (config.schemaApplique === empreinte && fs.existsSync(fichierBase())) return;

  journal.write(`\n[desktop] mise à jour de la base (${fichierBase()})\n`);
  const cli = path.join(web, 'prisma-cli', 'node_modules', 'prisma', 'build', 'index.js');
  const r = await executer(cli, ['db', 'push', '--skip-generate', '--schema', schema], web, env, journal);
  if (r.code !== 0) {
    throw new Error(`Mise à jour de la base de données impossible.\n\n${fin(r.sortie)}`);
  }
  config.schemaApplique = empreinte;
  ecrireConfig(config);
}

async function attendreServeur(url: string, enfant: ChildProcess, sortie: string[], delaiMs = 90_000) {
  const limite = Date.now() + delaiMs;
  while (Date.now() < limite) {
    if (enfant.exitCode !== null) {
      throw new Error(`Le serveur s'est arrêté au démarrage (code ${enfant.exitCode}).\n\n${fin(sortie.join(''))}`);
    }
    try {
      const r = await fetch(`${url}/login`, { redirect: 'manual' });
      if (r.status < 500) return;
    } catch { /* pas encore prêt */ }
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(`Le serveur ne répond pas après ${delaiMs / 1000} s.\n\n${fin(sortie.join(''))}`);
}

export async function demarrerServeur(): Promise<Serveur> {
  const web = dossierWeb();
  if (!fs.existsSync(path.join(web, 'desktop-serveur.mjs'))) {
    throw new Error(`Version Web introuvable dans ${web}.\nLancez d'abord « npm run build:web » dans le dossier Desktop.`);
  }

  const config = lireConfig();
  const journal = ouvrirJournal();
  const port = await portLibre(PORT_PREFERE);
  const url = `http://127.0.0.1:${port}`;
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
    CHECKPOINT_DISABLE: '1',
    PRISMA_HIDE_UPDATE_MESSAGE: '1',
    DATABASE_URL: `file:${fichierBase()}`,
    APP_DATA_DIR: dossierDonnees(),
    AUTH_SECRET: config.authSecret,
    NEXTAUTH_SECRET: config.authSecret,
    AUTH_TRUST_HOST: 'true',
    AUTH_URL: url,
    NEXTAUTH_URL: url,
    PORT: String(port),
    HOSTNAME: '127.0.0.1',
  };

  await synchroniserBase(web, env, config, journal);

  const init = await executer(path.join(web, 'desktop-init.cjs'), [], web, {
    ...env, DESKTOP_EMAIL: EMAIL_LOCAL, DESKTOP_PASSWORD: config.motDePasseLocal,
  }, journal);
  if (init.code !== 0) throw new Error(`Préparation de l'utilisateur local impossible.\n\n${fin(init.sortie)}`);

  const sortie: string[] = [];
  const enfant = lancerNode(path.join(web, 'desktop-serveur.mjs'), [], web, env, journal, sortie, true);
  await attendreServeur(url, enfant, sortie);
  sortie.length = 0;

  return {
    url,
    motDePasse: config.motDePasseLocal,
    arreter: () => {
      if (enfant.exitCode === null) enfant.kill('SIGTERM');
      journal.end();
    },
  };
}
