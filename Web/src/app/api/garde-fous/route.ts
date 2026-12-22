import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { lireGardeFous, quotaCompte, chercherDoublons, blocageCompte } from '@/lib/automation/protection';
import { estJeune, motsListeNoire } from '@/lib/garde-fous';

/**
 * Garde-fous pour l'interface : liste noire, état du compte (pause, santé, quota)
 * et titres / photo déjà publiés. Corps : { accountId?, titres?: string[], imagePath? }
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { accountId?: string; titres?: unknown; imagePath?: string };
  const g = await lireGardeFous();
  const reponse: Record<string, unknown> = {
    listeNoire: motsListeNoire(g.listeNoire),
    seuils: {
      ageJeuneJours: g.ageJeuneJours, karmaJeune: g.karmaJeune,
      postsParJour: g.postsParJour, postsParJourJeune: g.postsParJourJeune,
      cooldownSubredditMs: g.cooldownSubredditMs, fenetreDoublonsMs: g.fenetreDoublonsMs,
    },
  };

  if (body.accountId) {
    const a = await prisma.redditAccount.findFirst({ where: { id: body.accountId, userId: session.user.id } });
    if (a) {
      const jeune = (a.healthState === 'ok' || a.healthState === 'young') && estJeune(a, g);
      const titres = Array.isArray(body.titres) ? body.titres.filter((t): t is string => typeof t === 'string').slice(0, 50) : [];
      reponse.compte = {
        healthState: a.healthState,
        healthCheckedAt: a.healthCheckedAt,
        jeune,
        blocage: blocageCompte(a),
        quota: await quotaCompte(a.id, jeune, g),
      };
      reponse.doublons = await chercherDoublons(a.id, titres, typeof body.imagePath === 'string' ? body.imagePath : '', g);
    }
  }
  return NextResponse.json(reponse);
}
