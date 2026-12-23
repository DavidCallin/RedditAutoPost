// Construit la version Web en mode autonome et la prépare dans web-dist/ pour Electron.
// Usage : npm run build:web   (les dépendances de ../Web doivent être installées : cd ../Web && npm ci)
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.resolve(desktop, '..', 'Web');
const compile = path.join(web, '.next-desktop');
const sortie = path.join(desktop, 'web-dist');

function etape(texte) {
  console.log(`\n▶ ${texte}`);
}

function echec(texte) {
  console.error(`\n✖ ${texte}`);
  process.exit(1);
}

function lancer(commande, args, options = {}) {
  const r = spawnSync(commande, args, { stdio: 'inherit', shell: process.platform === 'win32', ...options });
  if (r.status !== 0) echec(`Échec de : ${commande} ${args.join(' ')}`);
}

/** Dossier d'un paquet, résolu comme Node le fait depuis `depuis` (sans sortir de Web) */
function resoudre(nom, depuis) {
  const racine = path.resolve(web);
  let dossier = path.resolve(depuis);
  for (;;) {
    if (path.basename(dossier) !== 'node_modules') {
      const candidat = path.join(dossier, 'node_modules', nom);
      if (fs.existsSync(path.join(candidat, 'package.json'))) return candidat;
    }
    if (dossier === racine) return null;
    const parent = path.dirname(dossier);
    if (parent === dossier) return null;
    dossier = parent;
  }
}

/** Copie des paquets et de toutes leurs dépendances, à la même place relative sous `vers` */
function copierAvecDependances(noms, vers) {
  const vus = new Set();
  const file = noms.map(n => [n, web]);
  while (file.length) {
    const [nom, depuis] = file.shift();
    const dossier = resoudre(nom, depuis);
    if (!dossier) {
      echec(`Paquet introuvable dans Web/node_modules : ${nom}`);
    }
    if (vus.has(dossier)) continue;
    vus.add(dossier);
    fs.cpSync(dossier, path.join(vers, path.relative(web, dossier)), { recursive: true });
    const pj = JSON.parse(fs.readFileSync(path.join(dossier, 'package.json'), 'utf8'));
    for (const dep of Object.keys(pj.dependencies ?? {})) file.push([dep, dossier]);
    for (const dep of Object.keys(pj.optionalDependencies ?? {})) {
      if (resoudre(dep, dossier)) file.push([dep, dossier]);
    }
  }
  return vus.size;
}

/** Fichiers qui ne doivent jamais partir dans le paquet : secrets et données */
function interdits(dossier) {
  const trouves = [];
  for (const entree of fs.readdirSync(dossier, { withFileTypes: true, recursive: true })) {
    if (!entree.isFile()) continue;
    const nom = entree.name;
    if (nom.startsWith('.env') || /\.db(-journal|-wal|-shm)?$/.test(nom)) {
      trouves.push(path.join(entree.parentPath ?? entree.path, nom));
    }
  }
  return trouves;
}

if (!fs.existsSync(path.join(web, 'node_modules', 'next'))) {
  echec(`Dépendances de la version Web absentes : lancez « npm ci » dans ${web}`);
}

etape('Client Prisma');
lancer('npx', ['--no-install', 'prisma', 'generate'], { cwd: web });

etape('Compilation de la version Web (mode autonome)');
fs.rmSync(compile, { recursive: true, force: true });
// Next réécrit ces fichiers pour son dossier de compilation : on rend ceux du site tels quels ensuite
const fichiersSite = ['next-env.d.ts', 'tsconfig.json'].map(f => path.join(web, f));
const contenusSite = fichiersSite.map(f => (fs.existsSync(f) ? fs.readFileSync(f) : null));
const restaurerSite = () => fichiersSite.forEach((f, i) => contenusSite[i] && fs.writeFileSync(f, contenusSite[i]));
process.on('exit', restaurerSite);
lancer('npx', ['--no-install', 'next', 'build'], {
  cwd: web,
  env: {
    ...process.env,
    NEXT_STANDALONE: '1',
    NEXT_TELEMETRY_DISABLED: '1',
    // Jamais la base de données de Web pendant la compilation
    DATABASE_URL: `file:${path.join(os.tmpdir(), 'reddit-assistant-build.db')}`,
  },
});

etape('Préparation de web-dist/');
fs.rmSync(sortie, { recursive: true, force: true });
fs.cpSync(path.join(compile, 'standalone'), sortie, { recursive: true });
// Sources et données du projet tracées avec le dossier : inutiles au serveur compilé
for (const d of ['src', 'prisma', 'uploads', 'public', 'tsconfig.tsbuildinfo', 'package-lock.json', 'README.md']) {
  fs.rmSync(path.join(sortie, d), { recursive: true, force: true });
}
fs.cpSync(path.join(compile, 'static'), path.join(sortie, '.next-desktop', 'static'), { recursive: true });
fs.mkdirSync(path.join(sortie, 'prisma'), { recursive: true });
fs.copyFileSync(path.join(web, 'prisma', 'schema.prisma'), path.join(sortie, 'prisma', 'schema.prisma'));
for (const f of ['desktop-init.cjs', 'desktop-serveur.mjs']) {
  fs.copyFileSync(path.join(desktop, 'scripts', f), path.join(sortie, f));
}
copierAvecDependances(['bcryptjs'], sortie);
const nbPaquets = copierAvecDependances(['prisma'], path.join(sortie, 'prisma-cli'));
console.log(`  outil prisma : ${nbPaquets} paquets`);

// Ménage : secrets et données copiés par Next (.env) ou par le traçage
for (const f of interdits(sortie)) fs.rmSync(f, { force: true });
if (!fs.existsSync(path.join(sortie, 'node_modules', '.prisma', 'client', 'index.js'))) {
  echec('Client Prisma absent de la version autonome (node_modules/.prisma/client)');
}
const restants = interdits(sortie);
if (restants.length) echec(`Fichiers sensibles encore présents :\n${restants.join('\n')}`);

const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: web, encoding: 'utf8' }).stdout?.trim() || '';
const schema = fs.readFileSync(path.join(sortie, 'prisma', 'schema.prisma'));
fs.writeFileSync(path.join(sortie, 'version.json'), JSON.stringify({
  commit,
  construitLe: new Date().toISOString(),
  schema: crypto.createHash('sha256').update(schema).digest('hex').slice(0, 16),
}, null, 2));

// Dossier intermédiaire : inutile ensuite, et l'éditeur ou tsc le verraient dans le projet Web
fs.rmSync(compile, { recursive: true, force: true });

console.log(`\n✔ Version Web prête dans ${sortie}${commit ? ` (commit ${commit})` : ''}`);
