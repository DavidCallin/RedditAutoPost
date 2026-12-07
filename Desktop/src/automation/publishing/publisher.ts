import type { Browser, Page } from 'puppeteer-core';
import { fillTextPost, fillLinkPost, clickSubmit } from '../forms/form-filler.js';
import { mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface PublishOptions {
  subredditName: string;
  title: string;
  content: string;
  url?: string;
  isLinkPost: boolean;
  autoPublish: boolean;
  capturesDir: string;
}

export interface PublishResult {
  success: boolean;
  status: 'published' | 'ready' | 'failed';
  publishedUrl?: string;
  error?: string;
  screenshotPath?: string;
  notes: string[];
}

export async function publishToSubreddit(
  browser: Browser,
  options: PublishOptions
): Promise<PublishResult> {
  const result: PublishResult = { success: false, status: 'failed', notes: [] };
  const tab = await browser.newPage();
  tab.on('dialog', (d) => d.accept());

  try {
    const postType = options.isLinkPost ? 'LINK' : 'TEXT';
    await tab.goto(
      `https://www.reddit.com/r/${options.subredditName}/submit?type=${postType}`,
      { waitUntil: 'domcontentloaded', timeout: 60000 }
    );
    await tab.bringToFront();

    if (options.isLinkPost && options.url) {
      await fillLinkPost(tab, options.title, options.url);
      result.notes.push(`lien utilisé : ${options.url}`);
    } else {
      await fillTextPost(tab, options.title, options.content);
    }

    if (options.autoPublish) {
      try {
        result.publishedUrl = await clickSubmit(tab);
        result.status = 'published';
        result.success = true;
      } catch (err) {
        result.status = 'failed';
        result.error = err instanceof Error ? err.message : 'Publication échouée';
        result.notes.push('Formulaire pré-rempli, publication automatique échouée');
        await captureScreenshot(tab, options.subredditName, options.capturesDir, result);
      }
    } else {
      result.status = 'ready';
      result.success = true;
      result.notes.push('Formulaire pré-rempli, publication manuelle requise');
    }
  } catch (err) {
    result.status = 'failed';
    result.error = err instanceof Error ? err.message : 'Erreur inconnue';
    await captureScreenshot(tab, options.subredditName, options.capturesDir, result);
  }

  return result;
}

async function captureScreenshot(
  page: Page,
  subredditName: string,
  capturesDir: string,
  result: PublishResult
): Promise<void> {
  try {
    if (!existsSync(capturesDir)) {
      mkdirSync(capturesDir, { recursive: true });
    }
    const path = join(capturesDir, `error_${subredditName}_${Date.now()}.png`);
    await page.screenshot({ path });
    result.screenshotPath = path;
  } catch {
    // Ignore screenshot errors
  }
}
