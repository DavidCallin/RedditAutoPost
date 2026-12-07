import type { Page } from 'puppeteer-core';
import { detectElement, detectSubmitButton, type DetectionResult } from '../selector-engine/index.js';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function typeIntoElement(result: DetectionResult, page: Page, text: string, delay: number = 20): Promise<void> {
  if (!result.element) {
    throw new Error('Element not found');
  }
  await result.element.evaluate((el) => (el as HTMLElement).scrollIntoView({ block: 'center' }));
  await result.element.focus();
  await page.keyboard.type(text, { delay });
}

export async function fillTitleField(page: Page, title: string): Promise<DetectionResult> {
  const result = await detectElement(page, 'title-field', { timeout: 30000 });
  if (!result.element) {
    throw new Error(`Champ titre introuvable. Stratégies tentées : ${result.attempts.map((a) => a.strategy).join(', ')}`);
  }
  await typeIntoElement(result, page, title, 20);
  return result;
}

export async function fillContentField(page: Page, content: string): Promise<DetectionResult> {
  const result = await detectElement(page, 'content-field', { timeout: 20000 });
  if (!result.element) {
    throw new Error(`Champ contenu introuvable. Stratégies tentées : ${result.attempts.map((a) => a.strategy).join(', ')}`);
  }
  await typeIntoElement(result, page, content, 10);
  return result;
}

export async function fillUrlField(page: Page, url: string): Promise<DetectionResult> {
  const result = await detectElement(page, 'url-field', { timeout: 20000 });
  if (!result.element) {
    throw new Error(`Champ URL introuvable. Stratégies tentées : ${result.attempts.map((a) => a.strategy).join(', ')}`);
  }
  await typeIntoElement(result, page, url, 10);
  return result;
}

export async function fillTextPost(page: Page, title: string, content: string): Promise<void> {
  await fillTitleField(page, title);
  await pause(500);
  await fillContentField(page, content);
}

export async function fillLinkPost(page: Page, title: string, url: string): Promise<void> {
  await fillTitleField(page, title);
  await pause(500);
  await fillUrlField(page, url);
}

export async function clickSubmit(page: Page): Promise<string> {
  const result = await detectSubmitButton(page);
  if (!result.element) {
    throw new Error('Bouton Publier introuvable');
  }

  // Wait for button to be enabled
  const start = Date.now();
  while (Date.now() - start < 10000) {
    const disabled = await result.element.evaluate((b) =>
      (b as HTMLButtonElement).disabled || b.getAttribute('aria-disabled') === 'true'
    );
    if (!disabled) break;
    await pause(500);
  }

  await pause(1000);
  await result.element.evaluate((b) => (b as HTMLElement).scrollIntoView({ block: 'center' }));
  await result.element.evaluate((b) => (b as HTMLElement).click());

  try {
    await page.waitForFunction(() => {
      const url = location.pathname;
      if (url.includes('/comments/')) return true;
      if (!url.includes('/submit') && url.includes('/r/')) return true;
      return false;
    }, { timeout: 30000 });
  } catch {
    const bodyText = await page.evaluate(() => document.body.innerText || '');
    if (bodyText.includes('limite de taux') || bodyText.includes('rate limit')) {
      throw new Error('Rate limit Reddit — trop de publications trop rapides, réessayez plus tard');
    }
    throw new Error('La page du post n\'a pas été atteinte après le clic (message d\'erreur, flair ou vérification affichés ?)');
  }

  await pause(2000);

  let publishedUrl = page.url();
  if (!publishedUrl.includes('/comments/')) {
    const postUrl = await page.evaluate(() => {
      const link = document.querySelector('a[href*="/comments/"]') as HTMLAnchorElement | null;
      return link?.href || null;
    });
    if (postUrl) publishedUrl = postUrl;
  }

  return publishedUrl;
}
