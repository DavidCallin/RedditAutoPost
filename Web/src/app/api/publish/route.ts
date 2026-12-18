import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { launchBrowser } from '@/lib/automation/browser';
import { registerBrowser } from '@/lib/automation/browser-registry';
import { postToSubreddit } from '@/lib/automation/campaign-runner';

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });

  const body = await req.json();
  const { accountId, subreddit, title, content, url, type, nsfw } = body as {
    accountId: string;
    subreddit: string;
    title: string;
    content?: string;
    url?: string;
    type?: string;
    nsfw?: boolean;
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

  let browser = null;
  try {
    const headlessSetting = await prisma.setting.findUnique({ where: { key: 'chrome.headless' } });
    const headless = headlessSetting?.value === 'true';

    browser = await launchBrowser(account.username, { headless });
    registerBrowser(browser, {
      username: account.username,
      purpose: 'campaign',
      headless,
      campaignName: `Publication r/${subredditName}`,
    });

    const page = await browser.newPage();
    await page.goto('https://www.reddit.com', { waitUntil: 'domcontentloaded', timeout: 15000 });
    await new Promise(r => setTimeout(r, 1500));

    let dbSubreddit = await prisma.subreddit.findUnique({ where: { name: subredditName } });

    const result = await postToSubreddit(
      page,
      subredditName,
      title,
      content || '',
      url || '',
      type || 'text',
      undefined,
      { nsfw: nsfw === true, subIsNsfw: dbSubreddit?.isNsfw ?? false },
    );

    if (!dbSubreddit) {
      dbSubreddit = await prisma.subreddit.create({ data: { name: subredditName } });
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
      success: result.success,
      publishedUrl: result.publishedUrl,
      error: result.error,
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
    await browser?.close();
  }
}
