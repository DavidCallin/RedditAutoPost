// connexion-manuelle.js
// Usage :
//   node connexion-manuelle.js                          -> lit options/option.txt, traite 3 subreddits
//   node connexion-manuelle.js --nb=5                   -> traite 5 subreddits
//   node connexion-manuelle.js --lien=monlien.com       -> lien utilisé pour les subreddits qui l'exigent
//   node connexion-manuelle.js --subname=NomDuSub       -> un seul subreddit (la ligne 1 du fichier est ignorée)
//   node connexion-manuelle.js --pubauto=off            -> désactive la publication automatique
//   node connexion-manuelle.js --file=autre/fichier.txt
//
// Format de options/option.txt :
//   Ligne 1 : mots-clés des subreddits à chercher, séparés par des virgules  (ignorée avec --subname)
//   Ligne 2 : titre du post
//   Ligne 3 et suivantes : contenu du post (retours à la ligne conservés)
//
// Déroulement :
//   1. Lance Chrome (profil dédié) ou s'y branche
//   2. Attend que TU te connectes à la main si besoin
//   3. Cherche les subreddits correspondant aux mots-clés (ou utilise --subname)
//   4. Pour chaque subreddit :
//        - vérifie les règles de titre : si le titre ne les respecte pas, le subreddit est ignoré
//        - détecte s'il n'accepte que les publications de type « lien »
//        - ouvre le formulaire pré-rempli (texte, ou lien)
//        - clique sur « Publier » automatiquement (sauf avec --pubauto=off : tu publies alors toi-même)
//   5. Écrit un rapport dans rapports/ (subreddits prêts, publiés, ignorés, erreurs, et pourquoi)
//   6. Demande : q pour quitter, r pour reprendre depuis le début (le fichier d'options est relu)
//   Chrome n'est jamais fermé.

import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import readline from 'node:readline';

// ---------- À adapter ----------
const CHROME = '/usr/bin/google-chrome';            // `which google-chrome` ou `which chromium`
const PROFIL = join(homedir(), 'chrome-puppeteer'); // profil dédié : les cookies y restent
const PORT = 9222;
const URL_LOGIN = 'https://www.reddit.com/login/';
const CHEMIN_LOGIN = '/login';

const FICHIER_OPTIONS = 'options/option.txt';
const NB_ONGLETS_DEFAUT = 3;   // nombre de subreddits ouverts (modifiable avec --nb=)
const DELAI_PUBLICATIONS_MS = 60000; // pause entre deux publications automatiques (évite les blocages de Reddit)
const FACTEUR_CANDIDATS = 3;   // on examine au plus nb × 3 subreddits (certains peuvent être ignorés)
const PAGES_MAX = 2;           // pages de 100 résultats par mot-clé
const MIN_ABONNES = 1000;      // filtre anti-bruit
const DELAI_MS = 7000;         // entre deux requêtes de recherche Reddit (évite les 429)
const FICHIER_SORTIE = 'subreddits.json';
const DOSSIER_CAPTURES = 'captures';
const DOSSIER_RAPPORTS = 'rapports';
// -------------------------------

const BROWSER_URL = `http://127.0.0.1:${PORT}`;
const pause = ms => new Promise(r => setTimeout(r, ms));

// Statuts utilisés dans le rapport
const STATUTS = {
  PUBLIE: 'Publié automatiquement',
  PRET: 'Formulaire pré-rempli, prêt à publier',
  PUBLICATION_ECHEC: 'Formulaire pré-rempli mais publication automatique échouée (à publier manuellement)',
  IGNORE_TITRE: 'Ignoré : titre non conforme aux règles',
  IGNORE_LIEN: 'Ignoré : lien exigé et non fourni (N)',
  IGNORE_LIEN_TOUS: 'Ignoré : lien exigé et non fourni (NA)',
  ERREUR: 'Erreur à l\'ouverture ou au remplissage',
  INACCESSIBLE: 'Subreddit introuvable ou inaccessible',
};

// ---------- Liens ----------

// Accepte "monlien.com" ou "https://monlien.com/page". Retourne null si invalide.
function normaliserLien(texte) {
  const t = (texte || '').trim();
  if (!t || /\s/.test(t)) return null;
  const avecProtocole = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(avecProtocole);
    if (!u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

// ---------- Arguments et fichier d'options ----------

function lireArguments() {
  const args = { nb: NB_ONGLETS_DEFAUT, file: FICHIER_OPTIONS, lien: null, subname: null, pubauto: true };
  for (const a of process.argv.slice(2)) {
    if (a.startsWith('--nb=')) {
      args.nb = Math.max(1, parseInt(a.slice(5), 10) || NB_ONGLETS_DEFAUT);
    } else if (a.startsWith('--file=')) {
      args.file = a.slice(7);
    } else if (a.startsWith('--lien=')) {
      args.lien = normaliserLien(a.slice(7));
      if (!args.lien) throw new Error(`Lien invalide : "${a.slice(7)}" (exemple : --lien=monlien.com)`);
    } else if (a.startsWith('--subname=')) {
      const nom = a.slice(10).trim().replace(/^\/?r\//i, '');
      if (!/^[A-Za-z0-9_]{2,21}$/.test(nom)) {
        throw new Error(`Nom de subreddit invalide : "${a.slice(10)}" (exemple : --subname=webdev)`);
      }
      args.subname = nom;
    } else if (a.startsWith('--pubauto=')) {
      const v = a.slice(10).trim().toLowerCase();
      if (['off', 'false', '0', 'non'].includes(v)) args.pubauto = false;
      else if (['on', 'true', '1', 'oui'].includes(v)) args.pubauto = true;
      else throw new Error(`Valeur invalide pour --pubauto : "${a.slice(10)}" (utilise on ou off)`);
    } else {
      console.log(`Argument ignoré : ${a}`);
    }
  }
  return args;
}

function lireOptions(chemin, ignorerMotsCles) {
  if (!existsSync(chemin)) {
    throw new Error(
      `Fichier introuvable : ${chemin}\n` +
      `Crée-le avec :\n  ligne 1 = mots-clés (séparés par des virgules)\n  ligne 2 = titre\n  ligne 3+ = contenu`
    );
  }
  const lignes = readFileSync(chemin, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  const motsCles = ignorerMotsCles
    ? []
    : (lignes[0] || '').split(',').map(s => s.trim()).filter(Boolean);
  const titre = (lignes[1] || '').trim();
  const contenu = lignes.slice(2).join('\n').trim();

  if (!ignorerMotsCles && motsCles.length === 0) throw new Error('Ligne 1 vide : indique au moins un mot-clé.');
  if (!titre) throw new Error('Ligne 2 vide : indique le titre du post.');
  if (!contenu) throw new Error('Contenu vide : écris le contenu du post à partir de la ligne 3.');
  if (titre.length > 300) throw new Error(`Titre trop long (${titre.length}/300 caractères max).`);

  return { motsCles, titre, contenu };
}

// ---------- Chrome ----------

async function brancherChrome() {
  try {
    return await puppeteer.connect({ browserURL: BROWSER_URL, defaultViewport: null });
  } catch { /* pas encore lancé */ }

  console.log('Lancement de Chrome…');
  const chrome = spawn(CHROME, [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFIL}`,
    '--no-first-run',
    '--no-default-browser-check',
  ], { detached: true, stdio: 'ignore' });
  chrome.unref();

  for (let i = 0; i < 30; i++) {
    await pause(500);
    try {
      return await puppeteer.connect({ browserURL: BROWSER_URL, defaultViewport: null });
    } catch { /* pas encore prêt */ }
  }
  throw new Error(`Chrome ne répond pas sur le port ${PORT}. Vérifie le chemin : ${CHROME}`);
}

function attendreEntree(message) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const promesse = new Promise(resolve => rl.question(message, (txt) => { rl.close(); resolve(txt); }));
  return { promesse, fermer: () => rl.close() };
}

function estConnecte(url) {
  return !url.includes(CHEMIN_LOGIN) && !url.includes('js_challenge');
}

async function attendreConnexionManuelle(page) {
  if (estConnecte(page.url())) return;

  console.log('\n>>> Connecte-toi dans la fenêtre Chrome (vérification anti-bot comprise).');
  console.log('>>> Le script repart tout seul quand tu quittes la page de connexion,');

  let fini = false;
  const auto = (async () => {
    while (!fini) {
      await pause(1000);
      if (estConnecte(page.url())) return 'auto';
    }
  })();
  const question = attendreEntree('>>> ou appuie sur Entrée ici quand c\'est fait.\n');
  const manuel = question.promesse.then(() => 'entree');

  const comment = await Promise.race([auto, manuel]);
  fini = true;
  question.fermer();
  console.log(comment === 'auto' ? 'Connexion détectée.' : 'Reprise manuelle.');
}

// Fin d'exécution : q = quitter, r = reprendre depuis le début
async function demanderSuite() {
  while (true) {
    const reponse = (await attendreEntree(
      '\n>>> Saisir q pour quitter ou r pour reprendre depuis le début (le fichier d\'options sera relu) : '
    ).promesse).trim().toLowerCase();
    if (reponse === 'q' || reponse === 'r') return reponse;
    console.log('Réponse non reconnue : tape q ou r.');
  }
}

// ---------- Reddit : requêtes JSON ----------

async function redditJson(page, chemin) {
  for (let essai = 1; essai <= 3; essai++) {
    const res = await page.evaluate(async (c) => {
      const r = await fetch(c, { credentials: 'include' });
      return { status: r.status, texte: await r.text() };
    }, chemin);

    if (res.status === 200) return JSON.parse(res.texte);
    if (res.status === 429) {
      console.log(`  429 (trop de requêtes), pause 60 s… [essai ${essai}/3]`);
      await pause(60000);
      continue;
    }
    throw new Error(`Reddit a répondu ${res.status} sur ${chemin}`);
  }
  throw new Error(`Abandon après 3 réponses 429 sur ${chemin}`);
}

async function chercherSubreddits(page, requetes) {
  const trouves = new Map();

  for (const q of requetes) {
    let after = null;
    for (let i = 0; i < PAGES_MAX; i++) {
      const chemin = `/subreddits/search.json?q=${encodeURIComponent(q)}&limit=100`
        + (after ? `&after=${after}` : '');
      const json = await redditJson(page, chemin);

      for (const { data: s } of json.data.children) {
        trouves.set(s.display_name.toLowerCase(), {
          nom: s.display_name,
          url: `https://www.reddit.com/r/${s.display_name}/`,
          abonnes: s.subscribers ?? 0,
          type: s.subreddit_type,
          nsfw: s.over18,
          description: (s.public_description || '').replace(/\s+/g, ' ').slice(0, 150),
          requete: q,
        });
      }
      console.log(`  "${q}" page ${i + 1} : ${json.data.children.length} résultats (total unique : ${trouves.size})`);

      after = json.data.after;
      await pause(DELAI_MS);
      if (!after) break;
    }
  }

  return [...trouves.values()]
    .filter(s => s.type === 'public' && !s.nsfw && s.abonnes >= MIN_ABONNES)
    .sort((a, b) => b.abonnes - a.abonnes);
}

async function lancerRecherche(page, requetes) {
  console.log(`\nRecherche des subreddits : ${requetes.join(', ')}`);
  const liste = await chercherSubreddits(page, requetes);
  writeFileSync(FICHIER_SORTIE, JSON.stringify(liste, null, 2));
  console.log(`\n${liste.length} subreddits retenus → ${FICHIER_SORTIE}`);
  console.table(liste.slice(0, 20).map(({ nom, abonnes, requete }) => ({ nom, abonnes, requete })));
  return liste;
}

// Infos générales du subreddit. Le champ submission_type vaut :
// "any" (texte ou lien), "self" (texte seulement) ou "link" (lien seulement).
async function lireAbout(page, nom) {
  try {
    const json = await redditJson(page, `/r/${encodeURIComponent(nom)}/about.json`);
    const d = json?.data;
    if (!d?.display_name) return { ok: false, erreur: 'réponse inattendue de Reddit' };
    return {
      ok: true,
      nom: d.display_name,
      abonnes: d.subscribers ?? 0,
      exigeLien: d.submission_type === 'link',
    };
  } catch (err) {
    return { ok: false, erreur: err.message };
  }
}

// Exigences de publication du subreddit (longueur du titre, mots obligatoires, regex, flair…)
async function lireExigences(page, nom) {
  try {
    const regles = await redditJson(page, `/api/v1/${encodeURIComponent(nom)}/post_requirements.json`);
    return { ok: true, regles };
  } catch (err) {
    return { ok: false, erreur: err.message };
  }
}

// ---------- Vérification du titre ----------

// Retourne la liste des raisons pour lesquelles le titre ne respecte pas les règles (vide = conforme).
// Convention : pour « mots obligatoires » et « regex », il suffit que le titre en satisfasse au moins un.
function verifierTitre(titre, regles) {
  const raisons = [];
  const minuscule = titre.toLowerCase();
  const liste = valeur => (Array.isArray(valeur) ? valeur : []).filter(v => typeof v === 'string' && v.length > 0);

  const min = regles.title_text_min_length;
  const max = regles.title_text_max_length;
  if (Number.isFinite(min) && min > 0 && titre.length < min) {
    raisons.push(`titre trop court (${titre.length} caractères, minimum ${min})`);
  }
  if (Number.isFinite(max) && max > 0 && titre.length > max) {
    raisons.push(`titre trop long (${titre.length} caractères, maximum ${max})`);
  }

  const requis = liste(regles.title_required_strings);
  if (requis.length > 0 && !requis.some(m => minuscule.includes(m.toLowerCase()))) {
    raisons.push(`le titre doit contenir : ${requis.join(' / ')}`);
  }

  const interdits = liste(regles.title_blacklisted_strings).filter(m => minuscule.includes(m.toLowerCase()));
  if (interdits.length > 0) {
    raisons.push(`le titre contient des termes interdits : ${interdits.join(', ')}`);
  }

  const regexes = liste(regles.title_regexes);
  if (regexes.length > 0) {
    let valides = 0;
    let correspond = false;
    for (const rx of regexes) {
      let re;
      try { re = new RegExp(rx, 'i'); } catch { continue; } // regex incompatible avec JavaScript : ignorée
      valides++;
      if (re.test(titre)) { correspond = true; break; }
    }
    if (valides > 0 && !correspond) {
      raisons.push(`le titre ne respecte pas le format imposé (${regexes.join(' | ')})`);
    }
  }

  return raisons;
}

// ---------- Lien exigé : question dans le terminal ----------

// Retourne { action: 'lien', lien } | { action: 'passer' } | { action: 'passer_tous' }
async function demanderLien(nom) {
  while (true) {
    const reponse = (await attendreEntree(
      `\nLe subreddit r/${nom} exige un lien, aucun n'a été fourni.\n` +
      `Entre un lien, tape N pour ignorer et passer au suivant, ou NA pour ignorer tous les autres subreddits nécessitant un lien :\n> `
    ).promesse).trim();

    const maj = reponse.toUpperCase();
    if (maj === 'NA') return { action: 'passer_tous' };
    if (maj === 'N') return { action: 'passer' };

    const lien = normaliserLien(reponse);
    if (lien) return { action: 'lien', lien };
    console.log('Réponse non reconnue : entre un lien valide (ex : monlien.com), N ou NA.');
  }
}

// ---------- Pré-remplissage des formulaires ----------

// Premier élément réellement visible parmi un ou plusieurs sélecteurs
// (le premier du DOM est souvent caché)
async function premierVisible(page, selecteurs, timeout = 20000) {
  const liste = Array.isArray(selecteurs) ? selecteurs : [selecteurs];
  const debut = Date.now();
  while (Date.now() - debut < timeout) {
    for (const selecteur of liste) {
      for (const el of await page.$$(selecteur)) {
        const box = await el.boundingBox();
        if (box && box.width > 0 && box.height > 0) return el;
      }
    }
    await pause(500);
  }
  throw new Error(`Aucun élément visible pour : ${liste.join(' | ')}`);
}

async function saisir(page, selecteurs, texte, delai, timeout) {
  const champ = await premierVisible(page, selecteurs, timeout);
  await champ.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await champ.focus();
  await page.keyboard.type(texte, { delay: delai });
}

const SEL_TITRE = 'pierce/textarea[name="title"]';
const SEL_CORPS = 'pierce/div[contenteditable="true"]';
// Champ URL du formulaire « Lien » : plusieurs variantes selon les versions de l'interface
const SEL_LIEN = [
  'pierce/textarea[name="link"]',
  'pierce/input[name="link"]',
  'pierce/textarea[placeholder*="Link" i]',
  'pierce/input[placeholder*="Link" i]',
  'pierce/textarea[placeholder*="Lien" i]',
  'pierce/input[placeholder*="Lien" i]',
  'pierce/input[type="url"]',
];

async function preRemplirTexte(onglet, titre, contenu) {
  await saisir(onglet, SEL_TITRE, titre, 20, 30000);
  await pause(500);
  await saisir(onglet, SEL_CORPS, contenu, 10, 20000);
}

async function preRemplirLien(onglet, titre, lien) {
  await saisir(onglet, SEL_TITRE, titre, 20, 30000);
  await pause(500);
  await saisir(onglet, SEL_LIEN, lien, 10, 20000);
}

// ---------- Publication automatique (uniquement avec --subname) ----------

// Bouton de publication : visible + texte « Publier » / « Post » / « Poster »
async function trouverBoutonPublier(page, timeout = 20000) {
  const debut = Date.now();
  while (Date.now() - debut < timeout) {
    for (const b of await page.$$('pierce/button')) {
      const box = await b.boundingBox();
      if (!box || box.width === 0 || box.height === 0) continue;
      const texte = (await b.evaluate(el => el.innerText || el.textContent || '')).trim().toLowerCase();
      if (/^(publier|post|poster)$/.test(texte)) return b;
    }
    await pause(500);
  }
  return null;
}

// Clique sur « Publier » et attend la page du post. Retourne l'URL du post publié.
async function publier(onglet) {
  const bouton = await trouverBoutonPublier(onglet);
  if (!bouton) throw new Error('bouton Publier introuvable');

  const debut = Date.now();
  while (await bouton.evaluate(b => b.disabled || b.getAttribute('aria-disabled') === 'true')) {
    if (Date.now() - debut > 10000) {
      throw new Error('bouton Publier désactivé (flair, règle ou champ manquant ?)');
    }
    await pause(500);
  }

  await pause(1000);
  await bouton.evaluate(b => b.scrollIntoView({ block: 'center' }));
  await bouton.evaluate(b => b.click());

  try {
    await onglet.waitForFunction(() => location.pathname.includes('/comments/'), { timeout: 30000 });
  } catch {
    throw new Error('la page du post n\'a pas été atteinte après le clic (message d\'erreur, flair ou vérification affichés ?)');
  }
  return onglet.url();
}

// ---------- Traitement des subreddits ----------

// Examine les subreddits un par un et remplit `resultats` (utilisé pour le rapport).
// publierAuto = true : clique sur « Publier » après le pré-remplissage (désactivé par --pubauto=off).
async function traiterSubreddits(browser, reddit, liste, nb, titre, contenu, etat, resultats, publierAuto) {
  if (liste.length === 0) {
    console.log('\nAucun subreddit trouvé : essaie d\'autres mots-clés.');
    return;
  }

  mkdirSync(DOSSIER_CAPTURES, { recursive: true });
  const candidats = liste.slice(0, nb * FACTEUR_CANDIDATS);
  let traites = 0;
  console.log(`\nTraitement de ${nb} subreddit(s) maximum (jusqu'à ${candidats.length} examinés)…`);

  for (const s of candidats) {
    if (traites >= nb) break;

    const entree = { nom: s.nom, abonnes: s.abonnes, statut: null, raisons: [], notes: [], type: null, url: null };
    resultats.push(entree);
    const terminer = (statut, ...raisons) => { entree.statut = statut; entree.raisons.push(...raisons); };

    // 1. Infos et exigences du subreddit
    const about = s.about ?? await lireAbout(reddit, s.nom);
    await pause(1000);
    const exigences = await lireExigences(reddit, s.nom);
    await pause(1000);

    const flairObligatoire = exigences.ok && Boolean(exigences.regles.is_flair_required);
    if (!about.ok) entree.notes.push(`type de publication non déterminé (${about.erreur}), traité comme un post texte`);
    if (!exigences.ok) entree.notes.push(`règles de titre non vérifiées (${exigences.erreur})`);
    if (flairObligatoire) entree.notes.push('flair obligatoire : à choisir manuellement avant de publier');

    // 2. Le titre respecte-t-il les règles ?
    if (exigences.ok) {
      const problemes = verifierTitre(titre, exigences.regles);
      if (problemes.length > 0) {
        terminer('IGNORE_TITRE', ...problemes);
        console.log(`  ⏭ r/${s.nom} ignoré : ${problemes.join(' ; ')}`);
        continue;
      }
    }

    // 3. Le subreddit exige-t-il un lien ?
    let lien = null;
    if (about.ok && about.exigeLien) {
      if (!etat.lien) {
        if (etat.ignorerLiens) {
          terminer('IGNORE_LIEN_TOUS', 'lien exigé, aucun fourni, et NA choisi précédemment');
          console.log(`  ⏭ r/${s.nom} exige un lien : ignoré (NA)`);
          continue;
        }
        const rep = await demanderLien(s.nom);
        if (rep.action === 'passer_tous') {
          etat.ignorerLiens = true;
          terminer('IGNORE_LIEN_TOUS', 'lien exigé, aucun fourni (NA : tous les suivants nécessitant un lien sont ignorés)');
          console.log(`  ⏭ r/${s.nom} ignoré, et tous les suivants nécessitant un lien aussi.`);
          continue;
        }
        if (rep.action === 'passer') {
          terminer('IGNORE_LIEN', 'lien exigé, aucun fourni (N)');
          console.log(`  ⏭ r/${s.nom} ignoré.`);
          continue;
        }
        etat.lien = rep.lien; // réutilisé pour les prochains subreddits qui exigent un lien
      }
      lien = etat.lien;
    }

    // 4. Ouverture et pré-remplissage
    traites++;
    entree.type = lien ? 'LIEN' : 'TEXTE';
    const onglet = await browser.newPage();
    onglet.on('dialog', d => d.accept());
    try {
      await onglet.goto(`https://www.reddit.com/r/${s.nom}/submit?type=${lien ? 'LINK' : 'TEXT'}`, {
        waitUntil: 'domcontentloaded', timeout: 60000,
      });
      await onglet.bringToFront();

      if (lien) {
        await preRemplirLien(onglet, titre, lien);
        entree.notes.push(`lien utilisé : ${lien}`);
      } else {
        await preRemplirTexte(onglet, titre, contenu);
      }
      console.log(`  ✔ r/${s.nom} (${s.abonnes} abonnés) : post ${entree.type} pré-rempli`);
    } catch (err) {
      terminer('ERREUR', err.message);
      console.log(`  ✘ r/${s.nom} : ${err.message}`);
      try {
        await onglet.screenshot({ path: join(DOSSIER_CAPTURES, `erreur_${s.nom}_${Date.now()}.png`) });
      } catch { /* ignore */ }
      await pause(1500);
      continue;
    }

    // 5. Publication automatique (--subname) ou manuelle
    if (publierAuto && !flairObligatoire) {
      try {
        entree.url = await publier(onglet);
        terminer('PUBLIE');
        console.log(`  🚀 r/${s.nom} : publié → ${entree.url}`);
        if (traites < nb) {
          console.log(`    Pause de ${DELAI_PUBLICATIONS_MS / 1000} s avant le subreddit suivant…`);
          await pause(DELAI_PUBLICATIONS_MS);
        }
      } catch (err) {
        terminer('PUBLICATION_ECHEC', err.message);
        console.log(`  ✘ r/${s.nom} : publication automatique échouée (${err.message}).`);
        console.log('    Le formulaire reste ouvert dans Chrome : publie-le toi-même.');
        try {
          await onglet.screenshot({ path: join(DOSSIER_CAPTURES, `publication_${s.nom}_${Date.now()}.png`) });
        } catch { /* ignore */ }
      }
    } else {
      if (publierAuto && flairObligatoire) {
        entree.notes.push('publication automatique non tentée (flair obligatoire) : choisis le flair puis publie toi-même');
        console.log('    ⚠ Flair obligatoire : choisis-le dans Chrome puis clique sur « Publier » toi-même.');
      }
      terminer('PRET');
      for (const n of entree.notes) console.log(`      ↳ ${n}`);
    }
    await pause(1500);
  }
}

// ---------- Rapport ----------

function ecrireRapport(rapport) {
  mkdirSync(DOSSIER_RAPPORTS, { recursive: true });
  const horodatage = rapport.date.toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const fichier = join(DOSSIER_RAPPORTS, `rapport_${horodatage}.txt`);

  const res = rapport.resultats;
  const publies = res.filter(r => r.statut === 'PUBLIE');
  const prets = res.filter(r => r.statut === 'PRET');
  const nonPublies = res.filter(r => r.statut !== 'PRET' && r.statut !== 'PUBLIE');
  const compte = statut => res.filter(r => r.statut === statut).length;

  const l = [];
  l.push('RAPPORT DE PUBLICATION');
  l.push('======================');
  l.push(`Date            : ${rapport.date.toLocaleString('fr-FR')}`);
  l.push(`Mode            : ${rapport.subname ? `subreddit ciblé r/${rapport.subname}` : `recherche par mots-clés (${rapport.motsCles.join(', ')})`}`);
  l.push(`Publication auto : ${rapport.pubauto ? 'activée' : 'désactivée (--pubauto=off)'}`);
  l.push(`Titre           : ${rapport.titre}`);
  l.push(`Lien (--lien)   : ${rapport.lien ?? '(aucun)'}`);
  if (!rapport.subname) l.push(`Subreddits trouvés : ${rapport.trouves}`);
  l.push(`Subreddits examinés : ${res.length}`);
  if (rapport.erreurFatale) l.push(`Erreur fatale   : ${rapport.erreurFatale}`);
  l.push('');
  l.push('RÉSUMÉ');
  l.push('------');
  l.push(`Publiés automatiquement                 : ${publies.length}`);
  l.push(`Prêts à publier (formulaire pré-rempli) : ${prets.length}`);
  l.push(`Publication automatique échouée         : ${compte('PUBLICATION_ECHEC')}`);
  l.push(`Ignorés, titre non conforme             : ${compte('IGNORE_TITRE')}`);
  l.push(`Ignorés, lien exigé et non fourni       : ${compte('IGNORE_LIEN') + compte('IGNORE_LIEN_TOUS')}`);
  l.push(`Erreurs                                 : ${compte('ERREUR')}`);
  l.push(`Inaccessibles                           : ${compte('INACCESSIBLE')}`);
  l.push('');
  l.push('PUBLIÉS AUTOMATIQUEMENT');
  l.push('-----------------------');
  if (publies.length === 0) l.push('(aucun)');
  for (const r of publies) {
    l.push(`- r/${r.nom} (${r.abonnes} abonnés) [post ${r.type}] : ${r.url}`);
    for (const n of r.notes) l.push(`    · ${n}`);
  }
  l.push('');
  l.push('PRÊTS À PUBLIER (la publication reste à faire manuellement dans Chrome)');
  l.push('----------------------------------------------------------------------');
  if (prets.length === 0) l.push('(aucun)');
  for (const r of prets) {
    l.push(`- r/${r.nom} (${r.abonnes} abonnés) [post ${r.type}]`);
    for (const n of r.notes) l.push(`    · ${n}`);
  }
  l.push('');
  l.push('NON PUBLIÉS ET POURQUOI');
  l.push('-----------------------');
  if (nonPublies.length === 0) l.push('(aucun)');
  for (const r of nonPublies) {
    l.push(`- r/${r.nom} (${r.abonnes} abonnés) : ${STATUTS[r.statut] ?? r.statut}`);
    for (const raison of r.raisons) l.push(`    · ${raison}`);
    for (const n of r.notes) l.push(`    · note : ${n}`);
  }
  l.push('');

  writeFileSync(fichier, l.join('\n'));
  return fichier;
}

// ---------- Une exécution complète ----------

async function executer(args) {
  const { motsCles, titre, contenu } = lireOptions(args.file, Boolean(args.subname));

  console.log(`Options lues depuis ${args.file}`);
  if (args.subname) {
    console.log(`  Subreddit : r/${args.subname} (ligne 1 du fichier ignorée)`);
  } else {
    console.log(`  Mots-clés : ${motsCles.join(' | ')}`);
    console.log(`  Onglets   : ${args.nb}`);
  }
  console.log(`  Titre     : ${titre}`);
  console.log(`  Contenu   : ${contenu.length} caractères`);
  console.log(`  Lien      : ${args.lien ?? '(aucun : demandé au besoin)'}`);
  console.log(`  Publication automatique : ${args.pubauto ? 'activée' : 'désactivée (--pubauto=off)'}`);

  const rapport = {
    date: new Date(),
    subname: args.subname,
    pubauto: args.pubauto,
    motsCles,
    titre,
    lien: args.lien,
    trouves: 0,
    resultats: [],
    erreurFatale: null,
  };

  let browser;
  let reddit;
  try {
    browser = await brancherChrome();

    const page = await browser.newPage();
    page.on('dialog', d => d.accept());
    await page.bringToFront();
    await page.goto(URL_LOGIN, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await attendreConnexionManuelle(page);
    console.log('URL actuelle :', page.url());
    await page.close().catch(() => {});

    // Onglet de travail sur old.reddit.com (les fetch .json partent de là)
    reddit = await browser.newPage();
    reddit.on('dialog', d => d.accept());
    await reddit.goto('https://old.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });

    const moi = await redditJson(reddit, '/api/me.json');
    if (!moi?.data?.name) {
      console.log('Attention : session Reddit non détectée, les résultats seront limités.');
    } else {
      console.log(`Reddit : connecté en tant que u/${moi.data.name}`);
    }

    let liste;
    let nb = args.nb;
    if (args.subname) {
      // Mode subreddit ciblé : pas de recherche, un seul subreddit
      const about = await lireAbout(reddit, args.subname);
      if (!about.ok) {
        rapport.resultats.push({
          nom: args.subname, abonnes: 0, statut: 'INACCESSIBLE', raisons: [about.erreur], notes: [], type: null, url: null,
        });
        throw new Error(`r/${args.subname} introuvable ou inaccessible (${about.erreur})`);
      }
      liste = [{ nom: about.nom, abonnes: about.abonnes, about }];
      nb = 1;
    } else {
      liste = await lancerRecherche(reddit, motsCles);
    }
    rapport.trouves = liste.length;

    // État de cette exécution : lien courant et choix « NA »
    const etat = { lien: args.lien, ignorerLiens: false };
    await traiterSubreddits(browser, reddit, liste, nb, titre, contenu, etat, rapport.resultats, args.pubauto);

    const prets = rapport.resultats.filter(r => r.statut === 'PRET').length;
    const nonOuverts = rapport.resultats.filter(r => ['IGNORE_TITRE', 'IGNORE_LIEN', 'IGNORE_LIEN_TOUS', 'ERREUR', 'INACCESSIBLE'].includes(r.statut));
    if (nonOuverts.length > 0) {
      console.log(`\nNon ouverts : ${nonOuverts.map(r => `r/${r.nom}`).join(', ')} (détails dans le rapport)`);
    }
    if (prets > 0) {
      console.log(`\n${prets} onglet(s) prêt(s) : relis chaque formulaire, choisis un flair si demandé,`);
      console.log('puis clique sur « Publier » toi-même. Lis les règles de chaque subreddit avant.');
    }
  } catch (err) {
    rapport.erreurFatale = err.message;
    throw err;
  } finally {
    try {
      console.log(`\nRapport : ${ecrireRapport(rapport)}`);
    } catch (e) {
      console.error('Impossible d\'écrire le rapport :', e.message);
    }
    if (reddit) await reddit.close().catch(() => {});
    if (browser) await browser.disconnect().catch(() => {});
  }
}

// ----------------------------

(async () => {
  let args;
  try {
    args = lireArguments();
  } catch (err) {
    console.error('Erreur :', err.message);
    process.exitCode = 1;
    return;
  }

  while (true) {
    try {
      await executer(args);
    } catch (err) {
      console.error('Erreur :', err.message); // on reste dans la boucle : q pour quitter, r pour réessayer
    }

    if (await demanderSuite() === 'q') break;
    console.log('\n──────────── Reprise depuis le début ────────────\n');
  }

  console.log('Fin du script. Chrome reste ouvert.');
})().catch(err => {
  console.error('Erreur :', err.message);
  process.exitCode = 1;
});