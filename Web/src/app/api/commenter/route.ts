import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { findBrowserByUsername } from '@/lib/automation/browser-registry';
import { RedditError } from '@/lib/automation/subreddit-rules';
import { compteTracking } from '@/lib/automation/tracking-account';
import { motsListeNoireActuels } from '@/lib/automation/protection';
import { subredditARisque } from '@/lib/garde-fous';
import { postsACommenter, MAX_SUBS_PAR_RECHERCHE, type TriPosts } from '@/lib/automation/a-commenter';

/** IP partagée : une recherche par minute et par utilisateur au plus */
const INTERVALLE_RECHERCHE_MS = 60_000;
const dernieresRecherches = new Map<string, number>();

const STATUTS = ['envoye', 'commente', 'ignore'] as const;
type Statut = (typeof STATUTS)[number];

/** Historique des 7 derniers jours */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  const depuis = new Date(Date.now() - 7 * 24 * 3600_000);
  const cibles = await prisma.commentTarget.findMany({
    where: { userId: session.user.id, updatedAt: { gte: depuis } },
    orderBy: { updatedAt: 'desc' },
    take: 200,
  });
  return NextResponse.json(cibles);
}

/** Cherche des posts à commenter dans les subreddits choisis (lecture seule, aucun commentaire publié) */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  const userId = session.user.id;

  const body = await req.json().catch(() => ({}));
  const subsDemandes: string[] = Array.isArray(body.subreddits)
    ? [...new Set<string>(body.subreddits.map((s: unknown) => String(s).trim().replace(/^r\//i, '').toLowerCase()).filter(Boolean))]
    : [];
  if (subsDemandes.length === 0) return NextResponse.json({ error: 'Choisissez au moins un subreddit' }, { status: 400 });
  if (subsDemandes.length > MAX_SUBS_PAR_RECHERCHE) {
    return NextResponse.json({ error: `${MAX_SUBS_PAR_RECHERCHE} subreddits au plus par recherche` }, { status: 400 });
  }
  const tri: TriPosts = ['hot', 'rising', 'new'].includes(body.tri) ? body.tri : 'hot';
  const parSub = Math.min(Math.max(Number(body.parSub) || 3, 1), 10);
  const maxAgeH = Math.min(Math.max(Number(body.maxAgeH) || 24, 1), 72);

  const attente = (dernieresRecherches.get(userId) ?? 0) + INTERVALLE_RECHERCHE_MS - Date.now();
  if (attente > 0) {
    return NextResponse.json(
      { error: `Patientez ${Math.ceil(attente / 1000)} s avant une nouvelle recherche (IP partagée, on ménage Reddit)` },
      { status: 429 },
    );
  }

  // Seulement des subreddits suivis, hors liste noire
  const suivis = await prisma.subredditWatch.findMany({
    where: { userId, active: true },
    include: { subreddit: { select: { name: true } } },
  });
  const nomsSuivis = new Map(suivis.map(w => [w.subreddit.name.toLowerCase(), w.subreddit.name]));
  const motsNoirs = await motsListeNoireActuels();
  const exclus: Array<{ subreddit: string; message: string }> = [];
  const subs: string[] = [];
  for (const s of subsDemandes) {
    const nom = nomsSuivis.get(s);
    if (!nom) exclus.push({ subreddit: s, message: 'pas dans les subreddits suivis' });
    else if (subredditARisque(nom, motsNoirs)) exclus.push({ subreddit: nom, message: 'liste noire' });
    else subs.push(nom);
  }
  if (subs.length === 0) return NextResponse.json({ error: 'Aucun subreddit utilisable', erreurs: exclus }, { status: 400 });

  const compte = await compteTracking(userId, body.accountId);
  if (!compte.ok) return NextResponse.json({ error: compte.error }, { status: compte.status });
  const account = compte.account;

  const deja = new Set(
    (await prisma.commentTarget.findMany({ where: { userId }, select: { postId: true } })).map(c => c.postId),
  );

  dernieresRecherches.set(userId, Date.now());
  let browser = null;
  let shouldClose = false;
  let page = null;
  try {
    const existing = findBrowserByUsername(account.username);
    if (existing) {
      browser = existing.browser;
    } else {
      browser = await launchBrowser(account.username);
      shouldClose = true;
    }
    page = await browser.newPage();
    await page.goto('https://old.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await new Promise(r => setTimeout(r, 1500));

    const res = await postsACommenter(page, subs, { tri, parSub, maxAgeH, auteurExclu: account.username, deja });
    return NextResponse.json({
      posts: res.posts,
      erreurs: [...exclus, ...res.erreurs],
      arret: res.arret,
      account: account.username,
    });
  } catch (err) {
    if (err instanceof RedditError) {
      return NextResponse.json(err.versJson(), { status: err.code === 'rate_limited' ? 429 : 502 });
    }
    return NextResponse.json({ error: `Erreur: ${String(err)}` }, { status: 500 });
  } finally {
    if (page && !shouldClose) await page.close().catch(() => {});
    if (shouldClose && browser) await browser.close().catch(() => {});
  }
}

/** Enregistre l'état de posts : envoyés à la modèle, commentés, ignorés */
export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  const userId = session.user.id;

  const body = await req.json().catch(() => ({}));
  const statut = body.status as Statut;
  if (!STATUTS.includes(statut)) return NextResponse.json({ error: 'Statut invalide' }, { status: 400 });
  const posts: any[] = Array.isArray(body.posts) ? body.posts.slice(0, 100) : [];
  if (posts.length === 0) return NextResponse.json({ error: 'Aucun post' }, { status: 400 });

  for (const p of posts) {
    const postId = String(p.id || '').replace(/^t3_/, '');
    if (!/^[a-z0-9]{3,12}$/i.test(postId)) continue;
    const url = String(p.url || '');
    if (url && !/^https:\/\/(www\.|old\.)?reddit\.com\//.test(url)) continue;
    await prisma.commentTarget.upsert({
      where: { userId_postId: { userId, postId } },
      update: { status: statut },
      create: {
        userId,
        postId,
        status: statut,
        subreddit: String(p.subreddit || '').slice(0, 100),
        title: String(p.titre ?? p.title ?? '').slice(0, 400),
        url: url || `https://www.reddit.com/comments/${postId}`,
        author: String(p.auteur ?? p.author ?? '').slice(0, 100),
      },
    });
  }
  return NextResponse.json({ ok: true });
}
