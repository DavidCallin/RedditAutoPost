'use client';

import { useCallback, useEffect, useState } from 'react';
import { Folder, FolderOpen, HardDrive, Image as ImageIcon, Loader2, Monitor, Upload, X, ChevronRight } from 'lucide-react';

type Contenu = {
  racine: string;
  dossier: string;
  existe: boolean;
  dossiers: Array<{ nom: string; chemin: string; images: number }>;
  images: Array<{ nom: string; chemin: string; absolu: string; taille: number }>;
};

const CLE_DOSSIER = 'imagePicker.dossier';

function nomFichier(chemin: string) {
  return chemin.split(/[\\/]/).pop() || chemin;
}

/**
 * Choix d'une image : envoyée depuis l'ordinateur ou prise dans la bibliothèque
 * de photos du serveur. `value` est le chemin de l'image sur le serveur.
 */
export function ImagePicker({ value, onChange, disabled }: {
  value: string;
  onChange: (imagePath: string) => void;
  disabled?: boolean;
}) {
  const [source, setSource] = useState<'aucune' | 'serveur'>('aucune');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [contenu, setContenu] = useState<Contenu | null>(null);
  const [chargement, setChargement] = useState(false);

  const ouvrir = useCallback(async (dossier: string) => {
    setChargement(true);
    setError('');
    try {
      let res = await fetch(`/api/media?dossier=${encodeURIComponent(dossier)}`);
      if (res.status === 404 && dossier) res = await fetch('/api/media?dossier=');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur');
      setContenu(data);
      try { localStorage.setItem(CLE_DOSSIER, data.dossier); } catch {}
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de lire le dossier du serveur');
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    if (source !== 'serveur' || contenu) return;
    let dernier = '';
    try { dernier = localStorage.getItem(CLE_DOSSIER) || ''; } catch {}
    ouvrir(dernier);
  }, [source, contenu, ouvrir]);

  async function envoyer(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await fetch('/api/campaigns/upload-image', { method: 'POST', body: formData });
      const data = await res.json();
      if (res.ok) onChange(data.imagePath);
      else setError(data.error || "Erreur lors de l'envoi de l'image");
    } catch {
      setError("Erreur lors de l'envoi de l'image");
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  if (value) {
    return (
      <div className="flex items-start gap-3">
        <div className="relative inline-block">
          <img src={`/api/media/fichier?absolu=${encodeURIComponent(value)}`} alt="Aperçu" className="max-h-48 rounded-lg border" />
          {!disabled && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-1 hover:opacity-80"
              title="Retirer l'image"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground break-all">{nomFichier(value)}</p>
      </div>
    );
  }

  const fil = contenu?.dossier ? contenu.dossier.split(/[\\/]/) : [];

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <label className={`flex items-center justify-center gap-2 h-20 border-2 border-dashed rounded-lg text-sm transition-colors ${disabled ? 'opacity-50' : 'cursor-pointer hover:border-primary/50'} border-muted-foreground/30 text-muted-foreground`}>
          {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><Monitor className="h-5 w-5" />Depuis l&apos;ordinateur</>}
          <input
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp"
            onChange={envoyer}
            className="hidden"
            disabled={uploading || disabled}
          />
        </label>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setSource(source === 'serveur' ? 'aucune' : 'serveur')}
          className={`flex items-center justify-center gap-2 h-20 border-2 border-dashed rounded-lg text-sm transition-colors disabled:opacity-50 ${source === 'serveur' ? 'border-primary text-foreground' : 'border-muted-foreground/30 text-muted-foreground hover:border-primary/50'}`}
        >
          <HardDrive className="h-5 w-5" />Depuis le serveur
        </button>
      </div>
      <p className="text-xs text-muted-foreground">JPG, PNG, GIF, WEBP — 20 Mo max</p>

      {source === 'serveur' && (
        <div className="rounded-lg border p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-1 text-sm">
            <button type="button" onClick={() => ouvrir('')} className="inline-flex items-center gap-1 text-primary hover:underline">
              <FolderOpen className="h-4 w-4" />Photos
            </button>
            {fil.map((nom, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                <ChevronRight className="h-3 w-3 text-muted-foreground" />
                <button type="button" onClick={() => ouvrir(fil.slice(0, i + 1).join('/'))} className="text-primary hover:underline">{nom}</button>
              </span>
            ))}
            {chargement && <Loader2 className="h-4 w-4 animate-spin ml-2" />}
          </div>

          {contenu && !contenu.existe && (
            <p className="text-sm text-amber-600 dark:text-amber-400">
              Le dossier <code>{contenu.racine}</code> n&apos;existe pas encore sur le serveur. Créez-le et copiez-y vos photos
              (sous-dossiers acceptés), ou indiquez un autre dossier dans Paramètres avancés → « Dossier des photos ».
            </p>
          )}

          {contenu?.existe && (
            <>
              {contenu.dossiers.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {contenu.dossiers.map(d => (
                    <button
                      key={d.chemin}
                      type="button"
                      onClick={() => ouvrir(d.chemin)}
                      className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm hover:bg-accent"
                    >
                      <Folder className="h-4 w-4" />{d.nom}
                      <span className="text-xs text-muted-foreground">({d.images})</span>
                    </button>
                  ))}
                </div>
              )}
              {contenu.images.length > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-80 overflow-y-auto">
                  {contenu.images.map(img => (
                    <button
                      key={img.chemin}
                      type="button"
                      onClick={() => { onChange(img.absolu); setSource('aucune'); }}
                      className="group space-y-1 text-left"
                      title={img.nom}
                    >
                      <img
                        src={`/api/media/fichier?chemin=${encodeURIComponent(img.chemin)}`}
                        alt={img.nom}
                        loading="lazy"
                        className="h-24 w-full rounded border object-cover group-hover:ring-2 group-hover:ring-primary"
                      />
                      <span className="block truncate text-xs text-muted-foreground">{img.nom}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground inline-flex items-center gap-1">
                  <ImageIcon className="h-4 w-4" />
                  {contenu.dossiers.length > 0 ? 'Pas de photo ici : ouvrez un sous-dossier.' : 'Aucune photo dans ce dossier.'}
                </p>
              )}
            </>
          )}
        </div>
      )}

      {error && <p className="text-xs text-destructive inline-flex items-center gap-1"><Upload className="h-3 w-3" />{error}</p>}
    </div>
  );
}
