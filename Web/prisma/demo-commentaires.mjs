/**
 * Données de DÉMO pour l'historique d'activité : 6 à 10 commentaires par jour sur les 3 derniers jours
 * pour un compte Reddit, et quelques posts « À commenter » passés à « commenté ».
 *
 *   node prisma/demo-commentaires.mjs                     ajoute (compte Salome_babbyy par défaut)
 *   node prisma/demo-commentaires.mjs --compte NomDuCompte
 *   node prisma/demo-commentaires.mjs --supprimer         retire toutes les données de démo
 *
 * Tout ce qui est ajouté porte un identifiant « demo_ » : rien n'est mélangé à la vraie activité,
 * et --supprimer remet la base dans son état d'avant. Base : DATABASE_URL (sinon celle du .env).
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const PREFIXE = 'demo_';
const CLE_COMPTES = 'demo.comptesCrees';

const args = process.argv.slice(2);
const supprimer = args.includes('--supprimer');
const nomCompte = args[args.indexOf('--compte') + 1] && args.includes('--compte') ? args[args.indexOf('--compte') + 1] : 'Salome_babbyy';

const SUBS = ['redheads', 'ginger', 'palegirls', 'FreckledGirls', 'Redhead', 'gingerhaired', 'SFWRedheads', 'RedheadBeauties'];
const TITRES = [
  'First time posting here, be nice 🙈',
  'Sunday mood ☀️',
  'Do freckles count as a personality trait?',
  'New hair colour, what do you think?',
  'Golden hour hits different',
  'Just me and my coffee this morning',
  'Feeling cute today',
  'My natural colour, no filter',
  'Rate my outfit for tonight',
  'Autumn vibes 🍂',
  'Cozy weekend at home',
  'Back from the beach!',
];
const COMMENTAIRES = [
  'Love this, the colours are gorgeous 😍',
  'That lighting is perfect honestly',
  'Freckles are the best, never hide them!',
  'You look so relaxed here, great vibe',
  'Okay this made my day 🥰',
  'The hair colour suits you so well',
  'Golden hour really is magic',
  'Same mood today haha ☕',
  'Such a pretty smile!',
  'This outfit is a 10/10',
  'I need to know where that top is from 👀',
  'So natural, love it',
  'Welcome! You fit right in here 💕',
  'Autumn is the best season, change my mind 🍂',
  'Cozy weekends are underrated',
  'This is giving main character energy',
  'Beautiful shot, who took it?',
  'Thank you, that is so sweet of you 💕',
  'Haha I wish I had your confidence',
  'The background is stunning too',
  'Redheads really do have more fun 🔥',
  'Love the vibe of this whole post',
  'You glow in this one ✨',
  'Saving this for hair inspo',
  'Can confirm, freckles are a personality trait 😂',
  'Stunning as always',
  'This is so wholesome, thank you for sharing',
  'Okay but the eyes 😍',
  'Perfect way to start the weekend',
  'Ahh thank you! Means a lot 🥹',
];

const hasard = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const choisir = (t) => t[Math.floor(Math.random() * t.length)];
const id36 = () => PREFIXE + Math.random().toString(36).slice(2, 9);

async function retirer() {
  const c = await prisma.redditComment.deleteMany({ where: { redditId: { startsWith: PREFIXE } } });
  const t = await prisma.commentTarget.deleteMany({ where: { postId: { startsWith: PREFIXE } } });
  const s = await prisma.setting.findUnique({ where: { key: CLE_COMPTES } });
  const ids = s ? JSON.parse(s.value || '[]') : [];
  const a = ids.length ? await prisma.redditAccount.deleteMany({ where: { id: { in: ids } } }) : { count: 0 };
  await prisma.setting.deleteMany({ where: { key: CLE_COMPTES } });
  console.log(`Démo retirée : ${c.count} commentaire(s), ${t.count} post(s) « À commenter », ${a.count} compte(s) créé(s) pour la démo.`);
}

async function ajouter() {
  let compte = await prisma.redditAccount.findFirst({ where: { username: nomCompte } });
  if (!compte) {
    // Compte absent de cette base : créé pour la démo (retiré par --supprimer)
    const user = await prisma.user.findFirst({ where: { role: 'superadmin', active: true }, orderBy: { createdAt: 'asc' } })
      ?? await prisma.user.findFirst({ orderBy: { createdAt: 'asc' } });
    if (!user) throw new Error('Aucun utilisateur dans la base');
    compte = await prisma.redditAccount.create({ data: { username: nomCompte, userId: user.id } });
    const s = await prisma.setting.findUnique({ where: { key: CLE_COMPTES } });
    const ids = [...new Set([...(s ? JSON.parse(s.value || '[]') : []), compte.id])];
    await prisma.setting.upsert({ where: { key: CLE_COMPTES }, update: { value: JSON.stringify(ids) }, create: { key: CLE_COMPTES, value: JSON.stringify(ids) } });
    console.log(`Compte u/${nomCompte} absent : créé pour la démo.`);
  }

  const maintenant = new Date();
  let total = 0;
  let cibles = 0;
  for (let j = 2; j >= 0; j--) {
    const jour = new Date(maintenant);
    jour.setDate(jour.getDate() - j);
    // Créneaux entre 9 h et 23 h (heure locale), jamais dans le futur
    const debut = new Date(jour); debut.setHours(9, 0, 0, 0);
    const fin = j === 0 ? maintenant : new Date(new Date(jour).setHours(23, 0, 0, 0));
    if (fin <= debut) continue;
    const n = hasard(6, 10);
    for (let i = 0; i < n; i++) {
      const postedAt = new Date(debut.getTime() + Math.random() * (fin.getTime() - debut.getTime()));
      const sub = choisir(SUBS);
      const postId = id36();
      const titre = choisir(TITRES);
      await prisma.redditComment.create({
        data: {
          accountId: compte.id,
          redditId: id36(),
          postId,
          subreddit: sub,
          postTitle: titre,
          permalink: '', // pas de lien : ces posts n'existent pas sur Reddit
          body: choisir(COMMENTAIRES),
          score: hasard(1, 24),
          state: 'live',
          postedAt,
        },
      });
      total++;
      // Environ un sur deux venait de « À commenter »
      if (Math.random() < 0.5) {
        const envoyeLe = new Date(postedAt.getTime() - hasard(20, 120) * 60_000);
        await prisma.commentTarget.create({
          data: {
            userId: compte.userId, postId, subreddit: sub, title: titre, url: '', author: '',
            status: 'commente', createdAt: envoyeLe, updatedAt: postedAt,
          },
        });
        cibles++;
      }
    }
    console.log(`${jour.toLocaleDateString('fr-FR')} : ${n} commentaire(s)`);
  }
  console.log(`Démo ajoutée pour u/${nomCompte} : ${total} commentaire(s), ${cibles} post(s) « À commenter » marqués commentés.`);
  console.log('Pour tout retirer : node prisma/demo-commentaires.mjs --supprimer');
}

try {
  await (supprimer ? retirer() : ajouter());
} finally {
  await prisma.$disconnect();
}
