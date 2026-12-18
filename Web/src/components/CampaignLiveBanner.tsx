'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, Clock, Monitor } from 'lucide-react';
import { formatDuration } from '@/lib/duration';

export interface LiveProgress {
  running?: boolean;
  waiting?: { until: number; subreddit: string | null } | null;
  captcha?: { subreddit: string; since: number; deadline: number } | null;
  vncUrl?: string | null;
}

/** Bip court, sans fichier audio (peut être bloqué tant que la page n'a reçu aucun clic) */
function bip() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch {}
}

export function CampaignLiveBanner({ progress, campaignName }: { progress: LiveProgress | null; campaignName?: string }) {
  const [now, setNow] = useState(() => Date.now());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const alerted = useRef<number | null>(null);

  const captcha = progress?.captcha ?? null;
  const waiting = progress?.waiting ?? null;

  useEffect(() => {
    if (typeof Notification !== 'undefined') setPermission(Notification.permission);
  }, []);

  useEffect(() => {
    if (!captcha && !waiting) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [captcha, waiting]);

  // Son + notification une seule fois par CAPTCHA
  useEffect(() => {
    if (!captcha || alerted.current === captcha.since) return;
    alerted.current = captcha.since;
    bip();
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('Action requise — CAPTCHA Reddit', {
        body: `${campaignName ? `${campaignName} : ` : ''}validez le CAPTCHA sur r/${captcha.subreddit} dans Chrome.`,
        requireInteraction: true,
      });
    }
  }, [captcha, campaignName]);

  if (captcha) {
    const restant = captcha.deadline - now;
    return (
      <div className="rounded-lg border-2 border-amber-400 bg-amber-50 dark:bg-amber-900/20 p-4 space-y-2">
        <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-5 w-5" />
          Action requise : Reddit demande de confirmer que vous n&apos;êtes pas un robot (r/{captcha.subreddit})
        </div>
        <p className="text-sm text-amber-900 dark:text-amber-200">
          La campagne est en pause. Validez le CAPTCHA dans la fenêtre Chrome ouverte par l&apos;outil :
          elle reprendra toute seule la même publication, puis les suivantes.
        </p>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="inline-flex items-center gap-1 font-mono">
            <Clock className="h-4 w-4" />
            {restant > 0 ? `${formatDuration(restant)} restantes` : 'Délai écoulé'}
          </span>
          {progress?.vncUrl && (
            <a href={progress.vncUrl} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary underline">
              <Monitor className="h-4 w-4" />Ouvrir l&apos;écran distant (Chrome)
            </a>
          )}
          {permission === 'default' && (
            <button
              type="button"
              onClick={async () => setPermission(await Notification.requestPermission())}
              className="inline-flex items-center gap-1 text-primary underline"
            >
              <Bell className="h-4 w-4" />Activer les notifications
            </button>
          )}
        </div>
      </div>
    );
  }

  if (waiting && waiting.until > now) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Clock className="h-4 w-4" />
        Prochaine publication{waiting.subreddit ? ` sur r/${waiting.subreddit}` : ''} dans{' '}
        <span className="font-mono text-foreground">{formatDuration(waiting.until - now)}</span>
        {permission === 'default' && (
          <button
            type="button"
            onClick={async () => setPermission(await Notification.requestPermission())}
            className="ml-2 inline-flex items-center gap-1 text-primary underline text-xs"
            title="Pour être prévenu si un CAPTCHA demande une validation"
          >
            <Bell className="h-3 w-3" />Activer les notifications
          </button>
        )}
      </div>
    );
  }

  return null;
}
