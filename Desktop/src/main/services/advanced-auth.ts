import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { app } from 'electron';

const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 1000;

let attemptCount = 0;
let lastAttemptTime = 0;

function getEnvPassword(): string | null {
  // In development, read from .env in project root
  // In production, read from .env next to the executable or in userData
  const possiblePaths = [
    path.join(process.cwd(), '.env'),
    path.join(app.getPath('userData'), '.env'),
  ];

  if (app.isPackaged) {
    possiblePaths.unshift(path.join(path.dirname(process.execPath), '.env'));
  }

  for (const envPath of possiblePaths) {
    try {
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf-8');
        for (const line of content.split(/\r?\n/)) {
          const match = line.match(/^ADVANCED_SETTINGS_PASSWORD=(.+)$/);
          if (match) {
            return match[1].trim().replace(/^["']|["']$/g, '');
          }
        }
      }
    } catch {
      // Skip unreadable files
    }
  }

  return null;
}

export function handleAdvancedAuth(password: string): { authenticated: boolean; error?: string; retryAfterMs?: number } {
  const now = Date.now();

  // Progressive delay after failures
  if (attemptCount >= MAX_ATTEMPTS) {
    const delay = BASE_DELAY_MS * Math.pow(2, attemptCount - MAX_ATTEMPTS);
    const elapsed = now - lastAttemptTime;
    if (elapsed < delay) {
      return {
        authenticated: false,
        error: 'Trop de tentatives. Réessayez plus tard.',
        retryAfterMs: delay - elapsed,
      };
    }
  }

  lastAttemptTime = now;

  const envPassword = getEnvPassword();

  if (!envPassword) {
    return {
      authenticated: false,
      error: 'Configuration du mot de passe manquante. Contactez l\'administrateur.',
    };
  }

  // Timing-safe comparison
  const inputBuffer = Buffer.from(password, 'utf-8');
  const expectedBuffer = Buffer.from(envPassword, 'utf-8');

  let match = false;
  if (inputBuffer.length === expectedBuffer.length) {
    match = crypto.timingSafeEqual(inputBuffer, expectedBuffer);
  } else {
    // Compare against itself to maintain constant timing, then set to false
    crypto.timingSafeEqual(expectedBuffer, expectedBuffer);
    match = false;
  }

  if (match) {
    attemptCount = 0;
    return { authenticated: true };
  }

  attemptCount++;
  return {
    authenticated: false,
    error: 'Mot de passe incorrect.',
    retryAfterMs: attemptCount >= MAX_ATTEMPTS ? BASE_DELAY_MS * Math.pow(2, attemptCount - MAX_ATTEMPTS) : undefined,
  };
}
