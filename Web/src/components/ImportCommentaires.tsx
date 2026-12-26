'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Download, Loader2 } from 'lucide-react';

interface Compte { id: string; username: string }

const CLE_COMPTE = 'historique.compteCommentaires';
const selectClasse = 'flex h-9 rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

/** Relit sur Reddit les commentaires écrits avec un compte et les ajoute à l'historique */
export function ImportCommentaires({ comptes, compteParDefaut }: { comptes: Compte[]; compteParDefaut?: string }) {
  const router = useRouter();
  const [compte, setCompte] = useState(compteParDefaut || comptes[0]?.id || '');
  const [jours, setJours] = useState('3');
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  // Dernier compte choisi (sauf compte imposé par le filtre de la page)
  useEffect(() => {
    if (compteParDefaut) return;
    const memorise = localStorage.getItem(CLE_COMPTE);
    if (memorise && comptes.some(c => c.id === memorise)) setCompte(memorise);
  }, [compteParDefaut, comptes]);

  if (comptes.length === 0) return null;

  async function importer() {
    setEnCours(true);
    setMessage(null);
    try {
      const rep = await fetch(`/api/accounts/${compte}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jours: Number(jours) }),
      });
      const data = await rep.json().catch(() => ({}));
      if (!rep.ok) {
        setMessage({ ok: false, texte: [data.resume || data.error || `Erreur ${rep.status}`, data.conseil].filter(Boolean).join(' — ') });
        return;
      }
      const cibles = data.ciblesCommentees ? `, ${data.ciblesCommentees} post(s) de « À commenter » passé(s) à « commenté »` : '';
      setMessage({
        ok: true,
        texte: data.lus === 0
          ? `Aucun commentaire de u/${data.account} sur ${data.jours} jour(s).`
          : `u/${data.account} : ${data.lus} commentaire(s) sur ${data.jours} jour(s), dont ${data.nouveaux} nouveau(x)${cibles}.`,
      });
      router.refresh();
    } catch (e) {
      setMessage({ ok: false, texte: String(e) });
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <select className={selectClasse} value={compte} onChange={e => { setCompte(e.target.value); localStorage.setItem(CLE_COMPTE, e.target.value); }} disabled={enCours} aria-label="Compte Reddit">
          {comptes.map(c => <option key={c.id} value={c.id}>u/{c.username}</option>)}
        </select>
        <select className={selectClasse} value={jours} onChange={e => setJours(e.target.value)} disabled={enCours} aria-label="Période">
          <option value="1">24 dernières heures</option>
          <option value="3">3 derniers jours</option>
          <option value="7">7 derniers jours</option>
          <option value="30">30 derniers jours</option>
        </select>
        <Button size="sm" onClick={importer} disabled={enCours || !compte}>
          {enCours ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
          Récupérer les commentaires
        </Button>
      </div>
      {message && (
        <p className={`text-sm ${message.ok ? 'text-muted-foreground' : 'text-destructive'}`}>{message.texte}</p>
      )}
    </div>
  );
}
