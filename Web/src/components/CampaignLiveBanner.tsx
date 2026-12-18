'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, Clock, Monitor, Play, X } from 'lucide-react';
import { formatDuration } from '@/lib/duration';

export interface LiveProgress {
  running?: boolean;
  waiting?: { until: number; subreddit: string | null } | null;
  /** Pause : action manuelle attendue dans Chrome (CAPTCHA à valider, image à ajouter) */
  attente?: { motif: 'captcha' | 'image' | 'publication'; subreddit: string; since: number; deadline: number; message: string } | null;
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

export function CampaignLiveBanner({ progress, campaignName, onContinuer, onAnnuler, quoi = 'La campagne' }: {
  progress: LiveProgress | null;
  campaignName?: string;
  /** Bouton « Continuer » : l'action a été faite dans Chrome */
  onContinuer?: () => Promise<void> | void;
  onAnnuler?: () => Promise<void> | void;
  /** Sujet des phrases : « La campagne », « La publication »… */
  quoi?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const alerted = useRef<number | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const captcha = progress?.attente ?? null;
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
      new Notification(
        captcha.motif === 'image' ? 'Action requise — image à ajouter'
          : captcha.motif === 'publication' ? 'À vous de publier' : 'Action requise — CAPTCHA Reddit', {
        body: `${campaignName ? `${campaignName} : ` : ''}${captcha.motif === 'image'
          ? `ajoutez l'image sur r/${captcha.subreddit} dans Chrome.`
          : captcha.motif === 'publication'
            ? `formulaire prêt sur r/${captcha.subreddit} : cliquez « Publier » dans Chrome.`
            : `validez le CAPTCHA sur r/${captcha.subreddit} dans Chrome.`}`,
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
          {captcha.motif === 'publication'
            ? <>À vous : vérifiez le formulaire et cliquez « Publier » dans Chrome (r/{captcha.subreddit})</>
            : captcha.motif === 'image'
            ? <>Action requise : ajoutez l&apos;image à la main (r/{captcha.subreddit})</>
            : <>Action requise : Reddit demande de confirmer que vous n&apos;êtes pas un robot (r/{captcha.subreddit})</>}
        </div>
        {captcha.motif === 'publication' ? (
          <div className="text-sm text-amber-900 dark:text-amber-200 space-y-1">
            {captcha.message.includes('À faire avant :') && (
              <p className="font-medium">À faire avant : {captcha.message.split('À faire avant :')[1].trim()}</p>
            )}
            <p>
              Le bot a rempli le formulaire et attend votre clic sur « Publier » dans l&apos;écran distant. Il détecte
              la publication tout seul{' '}(puis poste le CTA en commentaire si besoin) et passe au subreddit suivant.
              Sans clic avant la fin du délai, ce subreddit est abandonné.
            </p>
          </div>
        ) : captcha.motif === 'image' ? (
          <div className="text-sm text-amber-900 dark:text-amber-200 space-y-1">
            <p>{captcha.message.split(' Ajoutez')[0]}</p>
            <p>
              {quoi} est en pause, Chrome reste ouvert sur le formulaire. Dans l&apos;écran distant : onglet
              « Images », ajoutez l&apos;image, attendez son aperçu, puis cliquez <strong>Continuer</strong> ci-dessous.
              Ne cliquez pas sur « Publier » dans Reddit : l&apos;outil termine le post (titre, texte, NSFW, CTA).
            </p>
          </div>
        ) : (
          <p className="text-sm text-amber-900 dark:text-amber-200">
            {quoi} est en pause. Validez le CAPTCHA dans la fenêtre Chrome ouverte par l&apos;outil :
            la publication reprendra toute seule.
          </p>
        )}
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
          {onContinuer && (
            <button
              type="button"
              disabled={envoi}
              onClick={async () => { setEnvoi(true); try { await onContinuer(); } finally { setEnvoi(false); } }}
              className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {captcha.motif === 'publication'
                ? <><X className="h-4 w-4" />Passer ce subreddit</>
                : <><Play className="h-4 w-4" />Continuer</>}
            </button>
          )}
          {onAnnuler && (
            <button
              type="button"
              disabled={envoi}
              onClick={async () => { setEnvoi(true); try { await onAnnuler(); } finally { setEnvoi(false); } }}
              className="inline-flex items-center gap-1 text-destructive underline disabled:opacity-50"
            >
              <X className="h-4 w-4" />Annuler
            </button>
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
