import puppeteer, { type Browser, type Page } from 'puppeteer-core';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';

const DEFAULT_PORT = 9222;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface BrowserOptions {
  chromePath: string;
  profilePath: string;
  debugPort?: number;
  headless?: boolean;
}

export class BrowserManager {
  private browser: Browser | null = null;
  private chromeProcess: ChildProcess | null = null;

  async connect(options: BrowserOptions): Promise<Browser> {
    const port = options.debugPort || DEFAULT_PORT;
    const browserUrl = `http://127.0.0.1:${port}`;

    try {
      this.browser = await puppeteer.connect({ browserURL: browserUrl, defaultViewport: null });
      return this.browser;
    } catch {
      // Not running yet, launch it
    }

    if (!existsSync(options.profilePath)) {
      mkdirSync(options.profilePath, { recursive: true });
    }

    const args = [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${options.profilePath}`,
      '--no-first-run',
      '--no-default-browser-check',
    ];
    if (options.headless) {
      args.push('--headless=new');
    }

    this.chromeProcess = spawn(options.chromePath, args, { detached: true, stdio: 'ignore' });
    this.chromeProcess.unref();

    for (let i = 0; i < 30; i++) {
      await pause(500);
      try {
        this.browser = await puppeteer.connect({ browserURL: browserUrl, defaultViewport: null });
        return this.browser;
      } catch {
        // Not ready yet
      }
    }

    throw new Error(`Chrome ne répond pas sur le port ${port}. Vérifiez le chemin : ${options.chromePath}`);
  }

  async disconnect(): Promise<void> {
    if (this.browser) {
      try {
        await this.browser.disconnect();
      } catch {
        // Already disconnected
      }
      this.browser = null;
    }
  }

  getBrowser(): Browser | null {
    return this.browser;
  }

  async newPage(): Promise<Page> {
    if (!this.browser) throw new Error('Browser not connected');
    const page = await this.browser.newPage();
    page.on('dialog', (d) => d.accept());
    return page;
  }

  isConnected(): boolean {
    return this.browser !== null && this.browser.connected;
  }
}
