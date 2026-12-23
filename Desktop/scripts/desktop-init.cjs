// Exécuté par la version Desktop au démarrage (Electron en mode Node, dossier de la version Web embarquée) :
// crée ou remet en état l'utilisateur local connecté automatiquement.
// Variables : DATABASE_URL, DESKTOP_EMAIL, DESKTOP_PASSWORD.
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

async function main() {
  const email = process.env.DESKTOP_EMAIL;
  const motDePasse = process.env.DESKTOP_PASSWORD;
  if (!email || !motDePasse) throw new Error('DESKTOP_EMAIL et DESKTOP_PASSWORD requis');

  const db = new PrismaClient();
  try {
    const u = await db.user.findUnique({ where: { email } });
    if (!u) {
      await db.user.create({
        data: { email, name: 'Bureau', role: 'superadmin', passwordHash: bcrypt.hashSync(motDePasse, 10) },
      });
      console.log('[desktop-init] utilisateur local créé');
    } else if (!u.active || u.role !== 'superadmin' || !bcrypt.compareSync(motDePasse, u.passwordHash)) {
      await db.user.update({
        where: { id: u.id },
        data: { active: true, role: 'superadmin', passwordHash: bcrypt.hashSync(motDePasse, 10) },
      });
      console.log('[desktop-init] utilisateur local remis en état');
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch(e => {
  console.error('[desktop-init]', e);
  process.exit(1);
});
