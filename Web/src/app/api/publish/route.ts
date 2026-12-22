import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { registerBrowser } from '@/lib/automation/browser-registry';
import { publierAvecCta, messageCta, rappelsIntervention } from '@/lib/automation/campaign-runner';
import { ouvrirPublicationRapide, fermerPublicationRapide } from '@/lib/automation/manual-wait';
import { fetchSubredditRules, updateSubredditRules } from '@/lib/automation/subreddit-rules';
import { resoudreCta } from '@/lib/cta';
import { imageAutorisee } from '@/lib/media';
import {
  lireGardeFous, santeAJour, blocageCompte, quotaCompte, messageQuota, cooldownSubreddit, messageCooldown,
} from '@/lib/automation/protection';
import { ctaSansLien, subredditARisque } from '@/lib/garde-fous';

const QUICK_CAMPAIGN_NAME = 'Publications rapides';

/** Campagne technique qui regroupe les publications faites depuis la page « Publier » */
async function getQuickPublishCampaign(userId: string) {
  const existing = await prisma.campaign.findFirst({
    where: { userId, name: QUICK_CAMPAIGN_NAME, mode: 'quick', deletedAt: null },
  });
  if (existing) return existing;
  return prisma.campaign.create({
    data: {
      name: QUICK_CAMPAIGN_NAME,
      description: 'Créée automatiquement : regroupe les publications faites depuis la page Publier.',
      mode: 'quick',
      status: 'completed',
      userId,
    },
  });
}

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await req.json();
  const { accountId, subreddit, title, content, url, type, nsfw, ctaText, ctaMode, imagePath, publishId } = body as {
    accountId: string;
    subreddit: string;
    title: string;
    content?: string;
    url?: string;
    type?: string;
    nsfw?: boolean;
    ctaText?: string;
    ctaMode?: string;
    /** Chemin renvoyé par /api/campaigns/upload-image */
    imagePath?: string;
    /** Identifiant choisi par la page, pour suivre une pause manuelle (/api/publish/attente) */
    publishId?: string;
  };

  if (!accountId || !subreddit || !title) {
    return NextResponse.json({ error: 'Compte, subreddit et titre requis' }, { status: 400 });
  }

  const account = await prisma.redditAccount.findFirst({
    where: { id: accountId, userId: session.user.id },
  });
  if (!account) return NextResponse.json({ error: 'Compte introuvable' }, { status: 404 });

  const subredditName = subreddit.replace(/^r\//, '').trim();
  if (!subredditName) return NextResponse.json({ error: 'Nom de subreddit invalide' }, { status: 400 });

  // Image : envoyée par l'application ou prise dans la bibliothèque du serveur, rien d'autre
  let image = '';
  if (type === 'image') {
    image = imagePath || '';
    if (!(await imageAutorisee(image))) {
      return NextResponse.json({ error: 'Image manquante ou introuvable : choisissez une image avant de publier' }, { status: 400 });
    }
  }

  // Compte en pause, en shadowban ou suspendu : inutile d'ouvrir Chrome
  const dejaBloque = blocageCompte(account);
  if (dejaBloque) return NextResponse.json({ error: dejaBloque }, { status: 409 });

  const idSuivi = /^[a-z0-9-]{8,64}$/i.test(publishId || '') ? publishId! : `p-${Date.now()}`;
  const suivi = ouvrirPublicationRapide(idSuivi, session.user.id);
  const userId = session.user.id;

  let browser = null;
  try {
    const headlessSetting = await prisma.setting.findUnique({ where: { key: 'chrome.headless' } });
    browser = await launchBrowser(account.username, { headless: headlessSetting?.value === 'true' });
    // launchBrowser peut repasser en headless s'il n'y a pas d'écran : on lit l'état réel
    const headless = browser.process()?.spawnargs.some(a => a.startsWith('--headless')) ?? false;
    const timeoutSetting = parseInt((await prisma.setting.findUnique({ where: { key: 'automation.captchaTimeout' } }))?.value || '', 10);
    const timeoutMs = Number.isFinite(timeoutSetting) && timeoutSetting > 0 ? timeoutSetting : 10 * 60 * 1000;
    registerBrowser(browser, {
      username: account.username,
      purpose: 'campaign',
      headless,
      campaignName: `Publication r/${subredditName}`,
    });

    const page = await browser.newPage();
    await page.goto('https://www.reddit.com', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await new Promise(r => setTimeout(r, 1500));

    // Garde-fous : santé du compte, quota sur 24 h, délai avant de republier dans ce subreddit
    const g = await lireGardeFous();
    const sante = await santeAJour(page, account.id);
    const bloque = blocageCompte(await prisma.redditAccount.findUniqueOrThrow({ where: { id: account.id } }));
    if (bloque) return NextResponse.json({ error: bloque }, { status: 409 });
    const quota = await quotaCompte(account.id, sante.jeune, g);
    if (quota.utilises >= quota.max) {
      return NextResponse.json({ error: messageQuota(quota, sante.jeune) }, { status: 409 });
    }

    // Noms en minuscules en base (comme le tracking) : un seul enregistrement par subreddit
    const nomDb = subredditName.toLowerCase();
    let dbSubreddit = await prisma.subreddit.findUnique({ where: { name: nomDb } })
      ?? await prisma.subreddit.findUnique({ where: { name: subredditName } });
    if (!dbSubreddit) {
      dbSubreddit = await prisma.subreddit.create({ data: { name: nomDb } });
    }
    const cooldown = await cooldownSubreddit(account.id, dbSubreddit.id, g);
    if (cooldown) return NextResponse.json({ error: messageCooldown(subredditName, cooldown, g) }, { status: 409 });
    const notes: string[] = [];
    const motRisque = subredditARisque(subredditName, g.listeNoire);
    if (motRisque) {
      notes.push(`r/${subredditName} contient « ${motRisque} » (liste noire) : subreddit à risque pour le compte.`);
      await prisma.executionLog.create({
        data: { userId, level: 'warning', event: 'publish:risky', message: `Publication sur r/${subredditName} malgré la liste noire (mot-clé « ${motRisque} »).` },
      });
    }

    // CTA : celui saisi, sinon celui du compte ; placement selon les règles du subreddit.
    // Compte jeune : sans lien (le nom Telegram reste).
    const mode = ['auto', 'body', 'comment', 'none'].includes(ctaMode || '') ? ctaMode! : 'auto';
    let cta = mode === 'none' ? '' : resoudreCta(account, (ctaText || '').slice(0, 10000));
    if (sante.jeune && cta && ctaSansLien(cta) !== cta) {
      cta = ctaSansLien(cta);
      notes.push('Compte jeune : CTA publié sans lien. Mettez le lien Telegram dans la bio du profil Reddit.');
    }
    if (cta && mode === 'auto' && !dbSubreddit.lastRulesCheck) {
      // Règles jamais récupérées : nécessaires pour décider corps / commentaire
      try {
        const info = await fetchSubredditRules(page, subredditName);
        if (info) {
          await updateSubredditRules(dbSubreddit.id, info);
          dbSubreddit = (await prisma.subreddit.findUnique({ where: { id: dbSubreddit.id } }))!;
        }
      } catch {
        // on publie quand même : placement par défaut
      }
    }

    const { result, cta: ctaResult } = await publierAvecCta(page, {
      subreddit: { ...dbSubreddit, name: subredditName },
      title,
      content: content || '',
      url: (url || '').trim(),
      type: type || 'text',
      imagePath: image || undefined,
      cta,
      ctaMode: mode,
      options: {
        nsfw: nsfw === true,
        subIsNsfw: dbSubreddit.isNsfw,
        compte: account.username,
        // Pause avec Chrome ouvert : CAPTCHA à valider ou image à ajouter à la main
        ...rappelsIntervention(page, {
          ctrl: suivi, subreddit: subredditName, headless, timeoutMs,
          log: (level, event, message) => prisma.executionLog.create({ data: { userId, level, event, message } }),
        }),
      },
    });

    if (result.success && ctaResult) {
      const m = messageCta(subredditName, ctaResult);
      await prisma.executionLog.create({
        data: { userId: session.user.id, level: m.level, event: m.event, message: m.message },
      });
    }

    // Enregistrer la publication pour qu'elle soit suivie dans Performances
    try {
      const quickCampaign = await getQuickPublishCampaign(session.user.id);
      const post = await prisma.post.create({
        data: {
          name: `Publication rapide r/${subredditName}`,
          title,
          content: content || '',
          url: url || '',
          type: type || 'text',
          nsfw: nsfw === true,
          isDraft: false,
          campaignId: quickCampaign.id,
          userId: session.user.id,
        },
      });
      await prisma.publication.create({
        data: {
          campaignId: quickCampaign.id,
          postId: post.id,
          subredditId: dbSubreddit.id,
          accountId: account.id,
          status: result.success ? 'published' : 'failed',
          title,
          imagePath: image,
          publishedUrl: result.publishedUrl,
          error: result.error,
          screenshotPath: result.screenshotPath,
          operationId: `quick-${dbSubreddit.id}-${Date.now()}`,
          executedAt: new Date(),
        },
      });
    } catch {
      // non bloquant : la publication Reddit a eu lieu
    }

    await prisma.executionLog.create({
      data: {
        userId: session.user.id,
        level: result.success ? 'info' : 'error',
        event: result.success ? 'publish:success' : 'publish:failed',
        message: result.success
          ? `Publié sur r/${subredditName}${nsfw ? ' (NSFW)' : ''}: ${result.publishedUrl}`
          : `Échec publication r/${subredditName}: ${result.error}`,
      },
    });

    if (result.success) {
      try {
        const existing = await prisma.subredditWatch.findUnique({
          where: { subredditId_userId: { subredditId: dbSubreddit.id, userId: session.user.id } },
        });
        if (!existing) {
          await prisma.subredditWatch.create({
            data: { subredditId: dbSubreddit.id, userId: session.user.id, active: true },
          });
        } else if (!existing.active) {
          await prisma.subredditWatch.update({
            where: { id: existing.id },
            data: { active: true },
          });
        }
      } catch {
        // non-blocking
      }
    }

    return NextResponse.json({
      notes,
      success: result.success,
      publishedUrl: result.publishedUrl,
      error: result.error,
      cta: ctaResult && { placement: ctaResult.placement, raison: ctaResult.raison, risque: ctaResult.risque, ok: ctaResult.ok, error: ctaResult.error },
    });
  } catch (err) {
    await prisma.executionLog.create({
      data: {
        userId: session.user.id,
        level: 'error',
        event: 'publish:error',
        message: `Erreur publication r/${subredditName}: ${String(err)}`,
      },
    });
    return NextResponse.json({ error: String(err) }, { status: 500 });
  } finally {
    fermerPublicationRapide(idSuivi);
    await browser?.close();
  }
}
