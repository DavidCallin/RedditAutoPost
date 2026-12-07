import type { Page, ElementHandle } from 'puppeteer-core';
import { getActiveStrategies, type SelectorStrategy } from './element-definitions.js';

export interface DetectionResult {
  element: ElementHandle | null;
  strategy: SelectorStrategy | null;
  attempts: { strategy: string; found: number; error?: string }[];
}

export interface DetectionOptions {
  timeout?: number;
  requireVisible?: boolean;
  requireEnabled?: boolean;
  requireUnique?: boolean;
}

const DEFAULT_OPTIONS: DetectionOptions = {
  timeout: 20000,
  requireVisible: true,
  requireEnabled: false,
  requireUnique: false,
};

async function isVisible(element: ElementHandle): Promise<boolean> {
  try {
    const box = await element.boundingBox();
    return box !== null && box.width > 0 && box.height > 0;
  } catch {
    return false;
  }
}

async function isEnabled(element: ElementHandle): Promise<boolean> {
  try {
    return await element.evaluate((el) => {
      const htmlEl = el as HTMLElement;
      if ('disabled' in htmlEl && (htmlEl as HTMLButtonElement).disabled) return false;
      if (htmlEl.getAttribute('aria-disabled') === 'true') return false;
      return true;
    });
  } catch {
    return false;
  }
}

export async function detectElement(
  page: Page,
  elementId: string,
  options: DetectionOptions = {}
): Promise<DetectionResult> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const strategies = getActiveStrategies(elementId);
  const result: DetectionResult = { element: null, strategy: null, attempts: [] };

  if (strategies.length === 0) {
    result.attempts.push({ strategy: 'none', found: 0, error: `No strategies defined for ${elementId}` });
    return result;
  }

  const start = Date.now();

  while (Date.now() - start < (opts.timeout || 20000)) {
    for (const strategy of strategies) {
      try {
        let elements: ElementHandle[];

        if (strategy.type === 'text') {
          // Find buttons by visible text content
          elements = [];
          const buttons = await page.$$('pierce/button');
          for (const btn of buttons) {
            const text = await btn.evaluate((el) =>
              ((el as HTMLElement).innerText || el.textContent || '').trim().toLowerCase()
            );
            if (new RegExp(`^${strategy.selector}$`, 'i').test(text)) {
              elements.push(btn);
            }
          }
        } else {
          elements = await page.$$(strategy.selector);
        }

        const attempt = { strategy: strategy.name, found: elements.length };

        if (elements.length === 0) {
          result.attempts.push(attempt);
          continue;
        }

        if (opts.requireUnique && elements.length > 1) {
          result.attempts.push({ ...attempt, error: `Ambiguous: ${elements.length} matches` });
          continue;
        }

        // Find first visible element
        for (const el of elements) {
          if (opts.requireVisible && !(await isVisible(el))) continue;
          if (opts.requireEnabled && !(await isEnabled(el))) continue;

          result.element = el;
          result.strategy = strategy;
          result.attempts.push({ ...attempt });
          return result;
        }

        result.attempts.push({ ...attempt, error: 'No visible/enabled match' });
      } catch (err) {
        result.attempts.push({
          strategy: strategy.name,
          found: 0,
          error: err instanceof Error ? err.message : 'Unknown error',
        });
      }
    }

    await new Promise((r) => setTimeout(r, 500));
  }

  return result;
}

export async function detectSubmitButton(
  page: Page,
  options: DetectionOptions = {}
): Promise<DetectionResult> {
  return detectElement(page, 'submit-button', {
    ...options,
    requireVisible: true,
    requireEnabled: true,
  });
}
