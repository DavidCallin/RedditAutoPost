import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { prisma } from '@/lib/db';
import { registerBrowser, findBrowserByUsername } from './browser-registry';

const DEFAULT_CHROME_PATHS = [
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
];

function getProfilesDir(): string {
  return path.join(os.homedir(), '.config', 'reddit-assistant', 'profiles');
}

function getProfileDir(username: string): string {
  const dir = path.join(getProfilesDir(), username);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function getSetting(key: string): Promise<string | null> {
  const setting = await prisma.setting.findUnique({ where: { key } });
  return setting?.value || null;
}

async function findChromePath(): Promise<string> {
  const configured = await getSetting('chrome.path');
  if (configured && fs.existsSync(configured)) return configured;
  for (const p of DEFAULT_CHROME_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Chrome introuvable. Configurez le chemin dans Paramètres avancés.');
}

export async function launchBrowser(username: string, options?: { headless?: boolean }): Promise<Browser> {
  const chromePath = await findChromePath();
  const profileDir = getProfileDir(username);
  const headlessSetting = await getSetting('chrome.headless');
  const headless = options?.headless ?? headlessSetting === 'true';
  const debugPort = await getSetting('chrome.debugPort');

  const args = [
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    `--user-data-dir=${profileDir}`,
  ];

  if (debugPort) args.push(`--remote-debugging-port=${debugPort}`);

  return puppeteer.launch({
    executablePath: chromePath,
    headless,
    args,
    defaultViewport: null,
  });
}

export async function openBrowserForLogin(username: string, password?: string): Promise<string> {
  const headless = !!password;
  const browser = await launchBrowser(username, { headless });
  const browserId = registerBrowser(browser, {
    username,
    purpose: 'login',
    headless,
  });

  const pages = await browser.pages();
  const page = pages[0] || await browser.newPage();
  await page.goto('https://www.reddit.com/login', { waitUntil: 'domcontentloaded', timeout: 30000 });

  await prisma.redditAccount.updateMany({
    where: { username },
    data: { profilePath: getProfileDir(username) },
  });

  if (password) {
    const success = await autoLogin(page, username, password);
    await page.close();
    if (success) {
      await checkRedditSession(username);
      await browser.close();
    } else {
      await browser.close();
      throw new Error('Connexion automatique échouée — vérifiez les identifiants ou le CAPTCHA');
    }
  } else {
    browser.on('disconnected', async () => {
      await checkRedditSession(username);
    });
  }

  return browserId;
}

async function firstVisible(page: Page, selectors: string[], timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    for (const sel of selectors) {
      for (const el of await page.$$(sel)) {
        const box = await el.boundingBox();
        if (box && box.width > 0 && box.height > 0) return el;
      }
    }
    await new Promise(r => setTimeout(r, 500));
  }
  return null;
}

async function autoLogin(page: Page, username: string, password: string): Promise<boolean> {
  try {
    await new Promise(r => setTimeout(r, 2000));

    const userField = await firstVisible(page, [
      'pierce/input#login-username',
      'pierce/input[name="username"]',
      'pierce/input#loginUsername',
    ], 15000);
    if (!userField) throw new Error('Champ username introuvable');
    await userField.click({ count: 3 });
    await userField.type(username, { delay: 30 });
    await new Promise(r => setTimeout(r, 500));

    const passField = await firstVisible(page, [
      'pierce/input#login-password',
      'pierce/input[name="password"]',
      'pierce/input#loginPassword',
    ], 15000);
    if (!passField) throw new Error('Champ password introuvable');
    await passField.click({ count: 3 });
    await passField.type(password, { delay: 30 });
    await new Promise(r => setTimeout(r, 1000));

    const loginBtn = await findLoginButton(page, 10000);
    if (!loginBtn) throw new Error('Bouton de connexion introuvable');
    await loginBtn.click();

    await page.waitForFunction(
      () => !location.pathname.includes('/login'),
      { timeout: 30000 }
    );
    return true;
  } catch {
    return false;
  }
}

async function findLoginButton(page: Page, timeout = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    for (const b of await page.$$('pierce/button')) {
      const box = await b.boundingBox();
      if (!box || box.width === 0 || box.height === 0) continue;
      const text = await b.evaluate(el => ((el as HTMLElement).innerText || el.textContent || '').trim().toLowerCase());
      if (/^(se\s+connecter|log\s*in|sign\s*in)$/.test(text)) return b;
    }
    await new Promise(r => setTimeout(r, 500));
  }
  return null;
}

export async function checkRedditSession(username: string): Promise<boolean> {
  const existing = findBrowserByUsername(username);
  let browser: Browser | null = null;
  let shouldClose = false;

  try {
    if (existing) {
      // Réutiliser le navigateur déjà ouvert (le profil est verrouillé)
      browser = existing.browser;
    } else {
      // Pas de navigateur ouvert — on peut lancer un headless
      browser = await launchBrowser(username, { headless: true });
      registerBrowser(browser, { username, purpose: 'check', headless: true });
      shouldClose = true;
    }

    const page = await browser.newPage();
    await page.goto('https://old.reddit.com/', { waitUntil: 'domcontentloaded', timeout: 15000 });

    // Vérification fiable via l'API Reddit
    const redditUser = await page.evaluate(async () => {
      try {
        const r = await fetch('/api/me.json', { credentials: 'include' });
        if (r.status !== 200) return null;
        const data = await r.json();
        return data?.data?.name || null;
      } catch {
        return null;
      }
    });

    await page.close();

    const isLoggedIn = !!redditUser;
    const status = isLoggedIn ? 'connected' : 'disconnected';
    await prisma.redditAccount.updateMany({
      where: { username },
      data: {
        status,
        profilePath: getProfileDir(username),
        ...(isLoggedIn ? { lastConnected: new Date() } : {}),
      },
    });

    return isLoggedIn;
  } catch {
    await prisma.redditAccount.updateMany({
      where: { username },
      data: { status: 'disconnected' },
    });
    return false;
  } finally {
    if (shouldClose) {
      await browser?.close();
    }
  }
}
