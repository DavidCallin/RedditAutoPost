'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';

export type ReponseGardeFous = {
  listeNoire: string[];
  seuils: { postsParJour: number; postsParJourJeune: number; cooldownSubredditMs: number };
  compte?: {
    healthState: string;
    healthCheckedAt: string | null;
    jeune: boolean;
    blocage: string | null;
    quota: { utilises: number; max: number; libreA: string | null };
  };
  doublons?: {
    titres: Array<{ titre: string; subreddit: string; date: string }>;
    image: { subreddit: string; date: string; fois: number } | null;
  };
};

const jour = (d: string) => new Date(d).toLocaleDateString('fr-FR');

/**
 * Avertissements anti-spam pour un compte : pause / shadowban, quota sur 24 h,
 * compte jeune, titres ou photo déjà publiés. `onDonnees` reçoit aussi la liste noire.
 */
export function GardeFousInfo({ accountId, titres, imagePath, nbPosts, onDonnees }: {
  accountId: string;
  titres: string[];
  imagePath: string;
  /** Nombre de posts prévus (campagne) : avertit s'il dépasse le quota restant */
  nbPosts?: number;
  onDonnees?: (d: ReponseGardeFous) => void;
}) {
  const [d, setD] = useState<ReponseGardeFous | null>(null);
  const cleTitres = titres.join('\n');

  useEffect(() => {
    let annule = false;
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/garde-fous', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ accountId, titres: cleTitres.split('\n').filter(Boolean), imagePath }),
        });
        if (!res.ok || annule) return;
        const data: ReponseGardeFous = await res.json();
        setD(data);
        onDonnees?.(data);
      } catch {}
    }, 500);
    return () => { annule = true; clearTimeout(t); };
    // onDonnees volontairement hors dépendances (fonction recréée à chaque rendu du parent)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, cleTitres, imagePath]);

  const c = d?.compte;
  if (!c) return null;

  const restant = Math.max(0, c.quota.max - c.quota.utilises);
  const alertes: string[] = [];
  if (c.blocage) alertes.push(c.blocage);
  if (!c.blocage && restant === 0) {
    alertes.push(`Quota atteint : ${c.quota.utilises}/${c.quota.max} posts sur 24 h${c.jeune ? ' (compte jeune)' : ''}. Prochaine place vers ${c.quota.libreA ? new Date(c.quota.libreA).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '?'}.`);
  } else if (!c.blocage && nbPosts && nbPosts > restant) {
    alertes.push(`${nbPosts} subreddits sélectionnés mais il reste ${restant} post${restant > 1 ? 's' : ''} sur le quota de 24 h : la campagne s'arrêtera après ${restant} et vous indiquera quand relancer.`);
  }
  for (const t of d?.doublons?.titres ?? []) {
    alertes.push(`Titre déjà publié le ${jour(t.date)} sur r/${t.subreddit} : « ${t.titre} ». Variez les titres.`);
  }
  if (d?.doublons?.image) {
    const i = d.doublons.image;
    alertes.push(`Photo déjà publiée ${i.fois} fois récemment (dernière fois le ${jour(i.date)} sur r/${i.subreddit}).`);
  }

  const infos: string[] = [];
  if (c.jeune) infos.push(`Compte jeune : ${c.quota.max} posts/jour max et CTA publié sans lien (mettez le lien Telegram dans la bio).`);
  if (c.healthState === 'unknown') infos.push('Santé du compte jamais vérifiée : elle le sera au lancement (ou bouton « Santé » dans Comptes Reddit).');

  if (!alertes.length && !infos.length) {
    return (
      <p className="flex items-center gap-1 text-xs text-muted-foreground">
        <ShieldCheck className="h-3 w-3 text-green-600" />
        Garde-fous OK · {c.quota.utilises}/{c.quota.max} posts sur 24 h
      </p>
    );
  }
  return (
    <div className="space-y-1 text-xs">
      {alertes.map((a, i) => (
        <p key={i} className={`flex items-start gap-1 ${c.blocage || restant === 0 ? 'text-destructive' : 'text-amber-600 dark:text-amber-400'}`}>
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{a}
        </p>
      ))}
      {infos.map((a, i) => <p key={`i${i}`} className="text-muted-foreground">{a}</p>)}
    </div>
  );
}
