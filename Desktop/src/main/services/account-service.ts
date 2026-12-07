import { BrowserManager } from '../../automation/browser/manager.js';
import { publishToSubreddit } from '../../automation/publishing/publisher.js';
import { getDatabase } from './database.js';
import { app } from 'electron';

export type BrowserInfo = {
  accountId: string;
  username: string;
  purpose: 'login' | 'campaign' | 'check';
  headless: boolean;
  startedAt: Date;
};

const browsers = new Map<string, BrowserManager>();
const browserInfo = new Map<string, BrowserInfo>();

function getChromePath(): string {
  const db = getDatabase();
  // Try settings first, fallback to common paths
  const platform = process.platform;
  if (platform === 'win32') {
    return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  }
  if (platform === 'darwin') {
    return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  }
  return '/usr/bin/google-chrome';
}

export async function openBrowserForAccount(accountId: string): Promise<void> {
  const db = getDatabase();
  const account = await db.redditAccount.findUnique({ where: { id: accountId } });
  if (!account) throw new Error('Compte introuvable');

  let manager = browsers.get(accountId);
  if (!manager) {
    manager = new BrowserManager();
    browsers.set(accountId, manager);
  }

  if (!manager.isConnected()) {
    const accounts = await db.redditAccount.findMany({ orderBy: { createdAt: 'asc' } });
    const index = accounts.findIndex((a) => a.id === accountId);
    const port = 9222 + index;

    // Connexion = toujours visible, même si headless est activé dans les paramètres
    await manager.connect({
      chromePath: getChromePath(),
      profilePath: account.profilePath,
      debugPort: port,
      headless: false,
    });
  }

  browserInfo.set(accountId, {
    accountId,
    username: account.username,
    purpose: 'login',
    headless: false,
    startedAt: new Date(),
  });

  const page = await manager.newPage();
  await page.goto('https://www.reddit.com/login/', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  await page.bringToFront();
}

export async function checkAccountSession(accountId: string): Promise<boolean> {
  const db = getDatabase();
  const account = await db.redditAccount.findUnique({ where: { id: accountId } });
  if (!account) throw new Error('Compte introuvable');

  let manager = browsers.get(accountId);
  if (!manager || !manager.isConnected()) {
    // Can't check without an open browser
    await db.redditAccount.update({
      where: { id: accountId },
      data: { status: 'unknown' },
    });
    return false;
  }

  try {
    const page = await manager.newPage();
    await page.goto('https://old.reddit.com/', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });

    const result = await page.evaluate(async () => {
      const r = await fetch('/api/me.json', { credentials: 'include' });
      if (r.status !== 200) return null;
      const data = await r.json();
      return data?.data?.name || null;
    });

    await page.close();

    if (result) {
      await db.redditAccount.update({
        where: { id: accountId },
        data: {
          status: 'connected',
          lastConnected: new Date(),
        },
      });
      return true;
    } else {
      await db.redditAccount.update({
        where: { id: accountId },
        data: { status: 'expired' },
      });
      return false;
    }
  } catch {
    await db.redditAccount.update({
      where: { id: accountId },
      data: { status: 'unknown' },
    });
    return false;
  }
}

export function closeBrowserForAccount(accountId: string): void {
  const manager = browsers.get(accountId);
  if (manager) {
    manager.disconnect();
    browsers.delete(accountId);
  }
  browserInfo.delete(accountId);
}

export async function closeAllBrowsers(): Promise<number> {
  let count = 0;
  for (const [id, manager] of browsers) {
    await manager.disconnect();
    count++;
  }
  browsers.clear();
  browserInfo.clear();
  return count;
}

export interface PublishDirectParams {
  accountId: string;
  subreddit: string;
  title: string;
  content?: string;
  url?: string;
  type?: 'text' | 'link';
}

export async function publishDirect(params: PublishDirectParams): Promise<{ success: boolean; publishedUrl?: string; error?: string }> {
  const db = getDatabase();
  const account = await db.redditAccount.findUnique({ where: { id: params.accountId } });
  if (!account) throw new Error('Compte introuvable');

  let manager = browsers.get(params.accountId);
  if (!manager || !manager.isConnected()) {
    manager = new BrowserManager();
    browsers.set(params.accountId, manager);

    const accounts = await db.redditAccount.findMany({ orderBy: { createdAt: 'asc' } });
    const index = accounts.findIndex((a) => a.id === params.accountId);
    const port = 9222 + index;

    const settings = await db.setting.findMany();
    const headlessSetting = settings.find((s) => s.key === 'chrome.headless');
    const headless = headlessSetting?.value === 'true';

    await manager.connect({
      chromePath: getChromePath(),
      profilePath: account.profilePath,
      debugPort: port,
      headless,
    });
  }

  browserInfo.set(params.accountId, {
    accountId: params.accountId,
    username: account.username,
    purpose: 'campaign',
    headless: false,
    startedAt: new Date(),
  });

  const subredditName = params.subreddit.replace(/^r\//, '').trim();
  const isLinkPost = params.type === 'link' && !!params.url;
  const capturesDir = app.getPath('userData') + '/captures';

  const browser = manager.getBrowser();
  if (!browser) throw new Error('Navigateur non connecté');

  const result = await publishToSubreddit(browser, {
    subredditName,
    title: params.title,
    content: params.content || '',
    url: params.url,
    isLinkPost,
    autoPublish: true,
    capturesDir,
  });

  await db.executionLog.create({
    data: {
      level: result.success ? 'info' : 'error',
      event: result.success ? 'publish:success' : 'publish:failed',
      message: result.success
        ? `Publié sur r/${subredditName}: ${result.publishedUrl || ''}`
        : `Échec publication r/${subredditName}: ${result.error || ''}`,
    },
  });

  return {
    success: result.success,
    publishedUrl: result.publishedUrl,
    error: result.error,
  };
}

export function getActiveBrowsers(): BrowserInfo[] {
  const active: BrowserInfo[] = [];
  for (const [accountId, info] of browserInfo) {
    const manager = browsers.get(accountId);
    if (manager?.isConnected()) {
      active.push(info);
    } else {
      browserInfo.delete(accountId);
    }
  }
  return active;
}
