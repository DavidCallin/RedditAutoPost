import { type Browser } from 'puppeteer-core';

export type BrowserEntry = {
  id: string;
  username: string;
  purpose: 'login' | 'campaign' | 'check';
  headless: boolean;
  startedAt: Date;
  campaignName?: string;
  browser: Browser;
};

const activeBrowsers = new Map<string, BrowserEntry>();
let nextId = 1;

export function registerBrowser(
  browser: Browser,
  info: { username: string; purpose: BrowserEntry['purpose']; headless: boolean; campaignName?: string }
): string {
  const id = `browser-${nextId++}`;
  const entry: BrowserEntry = {
    id,
    ...info,
    startedAt: new Date(),
    browser,
  };
  activeBrowsers.set(id, entry);

  browser.on('disconnected', () => {
    activeBrowsers.delete(id);
  });

  return id;
}

export function unregisterBrowser(id: string): void {
  activeBrowsers.delete(id);
}

export function getActiveBrowsers(): Omit<BrowserEntry, 'browser'>[] {
  return Array.from(activeBrowsers.values()).map(({ browser, ...rest }) => rest);
}

export async function closeBrowser(id: string): Promise<boolean> {
  const entry = activeBrowsers.get(id);
  if (!entry) return false;
  try {
    await entry.browser.close();
  } catch {}
  activeBrowsers.delete(id);
  return true;
}

export async function closeAllBrowsers(): Promise<number> {
  let count = 0;
  for (const [id, entry] of activeBrowsers) {
    try {
      await entry.browser.close();
      count++;
    } catch {}
    activeBrowsers.delete(id);
  }
  return count;
}

export function getBrowserEntry(id: string): BrowserEntry | undefined {
  return activeBrowsers.get(id);
}

export function findBrowserByUsername(username: string): BrowserEntry | undefined {
  for (const entry of activeBrowsers.values()) {
    if (entry.username === username && entry.browser.connected) {
      return entry;
    }
  }
  return undefined;
}
