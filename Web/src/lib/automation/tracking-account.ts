import { prisma } from '@/lib/db';

/** Compte Reddit choisi pour le tracking (mémorisé par utilisateur) */
export const cleCompteTracking = (userId: string) => `tracking.accountId.${userId}`;

type Compte = NonNullable<Awaited<ReturnType<typeof prisma.redditAccount.findFirst>>>;

export type ResultatCompte =
  | { ok: true; account: Compte }
  | { ok: false; error: string; status: number };

export async function memoriserCompteTracking(userId: string, accountId: string) {
  await prisma.setting.upsert({
    where: { key: cleCompteTracking(userId) },
    update: { value: accountId },
    create: { key: cleCompteTracking(userId), value: accountId },
  });
}

export async function lireCompteTrackingMemorise(userId: string): Promise<string> {
  const s = await prisma.setting.findUnique({ where: { key: cleCompteTracking(userId) } });
  return s?.value || '';
}

/**
 * Compte à utiliser pour une action de tracking :
 * - `accountId` fourni : ce compte (doit appartenir à l'utilisateur et être connecté), mémorisé ;
 * - sinon le compte mémorisé s'il est connecté, sinon le premier compte connecté.
 */
export async function compteTracking(userId: string, accountId?: string | null): Promise<ResultatCompte> {
  if (accountId) {
    const account = await prisma.redditAccount.findFirst({ where: { id: accountId, userId } });
    if (!account) return { ok: false, error: 'Compte Reddit introuvable', status: 404 };
    if (account.status !== 'connected') {
      return { ok: false, error: `u/${account.username} n'est pas connecté : connectez-le dans Comptes ou choisissez un autre compte`, status: 400 };
    }
    await memoriserCompteTracking(userId, account.id);
    return { ok: true, account };
  }

  const memorise = await lireCompteTrackingMemorise(userId);
  if (memorise) {
    const account = await prisma.redditAccount.findFirst({ where: { id: memorise, userId, status: 'connected' } });
    if (account) return { ok: true, account };
  }
  const account = await prisma.redditAccount.findFirst({ where: { userId, status: 'connected' } });
  if (!account) return { ok: false, error: 'Aucun compte Reddit connecté', status: 400 };
  return { ok: true, account };
}
