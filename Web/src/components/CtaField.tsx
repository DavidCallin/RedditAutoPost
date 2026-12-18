'use client';

import { useRef } from 'react';
import { CTA_MODES, CTA_VARIABLES, DEFAULT_CTA_TEMPLATE, resoudreCta, type CtaAccount, type CtaMode } from '@/lib/cta';

const CHAMP = 'rounded-md border border-input bg-background text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

/**
 * Bloc « CTA Telegram » des formulaires de campagne et de publication :
 * placement, choix entre le CTA par défaut du compte et un CTA personnalisé, aperçu.
 * `texte` vide = CTA du compte.
 */
export function CtaField({
  compte, cible, mode, onMode, perso, onPerso, texte, onTexte, aideAuto,
}: {
  compte: (CtaAccount & { username?: string }) | null | undefined;
  cible: 'campagne' | 'post';
  mode: CtaMode;
  onMode: (m: CtaMode) => void;
  perso: boolean;
  onPerso: (p: boolean) => void;
  texte: string;
  onTexte: (t: string) => void;
  aideAuto?: React.ReactNode;
}) {
  const zone = useRef<HTMLTextAreaElement>(null);
  const ctaCompte = resoudreCta(compte);
  const apercu = mode === 'none' ? '' : resoudreCta(compte, perso ? texte : '');

  function choisirPerso(p: boolean) {
    onPerso(p);
    // Point de départ : le modèle du compte (ou le modèle par défaut), à modifier librement
    if (p && !texte.trim()) onTexte(compte?.ctaText?.trim() || DEFAULT_CTA_TEMPLATE);
  }

  function insererVariable(v: string) {
    const el = zone.current;
    if (!el) return onTexte(texte + v);
    const debut = el.selectionStart ?? texte.length;
    const fin = el.selectionEnd ?? texte.length;
    onTexte(texte.slice(0, debut) + v + texte.slice(fin));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(debut + v.length, debut + v.length);
    });
  }

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label htmlFor="cta-mode" className="text-sm font-medium">CTA Telegram</label>
        <select
          id="cta-mode"
          value={mode}
          onChange={e => onMode(e.target.value as CtaMode)}
          className={`h-8 px-2 text-sm ${CHAMP}`}
        >
          {CTA_MODES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
        </select>
      </div>

      {mode !== 'none' && (
        <>
          <div className="flex flex-col gap-1 text-sm" role="radiogroup" aria-label="Texte du CTA">
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="radio" name="cta-source" checked={!perso} onChange={() => choisirPerso(false)} className="mt-1 accent-primary" />
              <span>
                CTA par défaut du compte{compte?.username ? ` u/${compte.username}` : ''}
                <span className="block text-xs text-muted-foreground">
                  {ctaCompte || 'Non configuré : renseignez le Telegram du compte dans Comptes.'}
                </span>
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="radio" name="cta-source" checked={perso} onChange={() => choisirPerso(true)} className="accent-primary" />
              CTA personnalisé pour {cible === 'campagne' ? 'cette campagne' : 'ce post'}
            </label>
          </div>

          {perso && (
            <div className="space-y-1">
              <textarea
                ref={zone}
                value={texte}
                onChange={e => onTexte(e.target.value)}
                maxLength={10000}
                className={`flex w-full px-3 py-2 text-sm placeholder:text-muted-foreground min-h-[80px] ${CHAMP}`}
                placeholder="Ex : New pics every day on my Telegram {telegram_username} 💌 {telegram_url}"
                aria-label="CTA personnalisé"
              />
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>Insérer :</span>
                {CTA_VARIABLES.map(v => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => insererVariable(v)}
                    className="rounded border px-1.5 py-0.5 font-mono hover:bg-muted"
                  >
                    {v}
                  </button>
                ))}
                <span>— remplacées par le Telegram du compte. Vous pouvez aussi écrire le lien en dur.</span>
              </div>
            </div>
          )}

          <div className="rounded-md bg-muted p-2 text-xs">
            <span className="font-medium">CTA publié : </span>
            {apercu
              ? <span className="whitespace-pre-wrap">{apercu}</span>
              : <span className="text-amber-600 dark:text-amber-400">
                  aucun — {perso ? 'saisissez un texte' : <>configurez le Telegram du compte dans <a href="/accounts" className="underline">Comptes</a> ou choisissez un CTA personnalisé</>}.
                </span>}
          </div>
          {aideAuto}
        </>
      )}
    </div>
  );
}
