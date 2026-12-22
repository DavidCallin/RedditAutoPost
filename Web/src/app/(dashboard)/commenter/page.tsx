'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  MessageSquare, Search, Loader2, Copy, Check, EyeOff, ExternalLink, AlertTriangle, Info, History,
} from 'lucide-react';
import { subredditARisque } from '@/lib/garde-fous';
import {
  messagePourEnvoi, MAX_SUBS_PAR_RECHERCHE, TRIS_POSTS, type PostACommenter, type TriPosts,
} from '@/lib/commenter';

interface CompteReddit { id: string; username: string; status: string }
interface Suivi { id: string; subreddit: { name: string; isNsfw: boolean; subscribers: number | null } }
interface Cible {
  id: string; postId: string; subreddit: string; title: string; url: string; author: string;
  status: 'envoye' | 'commente' | 'ignore'; updatedAt: string;
}

const STATUTS: Record<Cible['status'], { label: string; variant: 'secondary' | 'success' | 'outline' }> = {
  envoye: { label: 'Envoyé', variant: 'secondary' },
  commente: { label: 'Commenté', variant: 'success' },
  ignore: { label: 'Ignoré', variant: 'outline' },
};

const CLE_SUBS = 'commenter.subs';
const selectClasse = 'flex h-9 rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

function depuis(ms: number): string {
  const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} j`;
}

/** Copie dans le presse-papiers ; l'app est servie en http, où navigator.clipboard n'existe pas */
async function copier(texte: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(texte);
      return true;
    }
  } catch { /* repli ci-dessous */ }
  const zone = document.createElement('textarea');
  zone.value = texte;
  zone.setAttribute('readonly', '');
  zone.style.position = 'fixed';
  zone.style.opacity = '0';
  document.body.appendChild(zone);
  zone.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  document.body.removeChild(zone);
  return ok;
}

export default function CommenterPage() {
  const [comptes, setComptes] = useState<CompteReddit[]>([]);
  const [compteId, setCompteId] = useState('');
  const [suivis, setSuivis] = useState<Suivi[]>([]);
  const [listeNoire, setListeNoire] = useState<string[]>([]);
  const [choisis, setChoisis] = useState<string[]>([]);
  const [tri, setTri] = useState<TriPosts>('hot');
  const [parSub, setParSub] = useState(3);
  const [maxAgeH, setMaxAgeH] = useState(24);

  const [recherche, setRecherche] = useState(false);
  const [erreur, setErreur] = useState('');
  const [avertissements, setAvertissements] = useState<Array<{ subreddit: string; message: string }>>([]);
  const [posts, setPosts] = useState<PostACommenter[]>([]);
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [texteCopie, setTexteCopie] = useState('');
  const [copieOk, setCopieOk] = useState<boolean | null>(null);
  const [historique, setHistorique] = useState<Cible[]>([]);

  const chargerHistorique = useCallback(() => {
    fetch('/api/commenter').then(r => (r.ok ? r.json() : [])).then(setHistorique).catch(() => {});
  }, []);

  useEffect(() => {
    Promise.all([
      fetch('/api/accounts').then(r => (r.ok ? r.json() : [])),
      fetch('/api/tracking/account').then(r => (r.ok ? r.json() : {})),
      fetch('/api/tracking').then(r => (r.ok ? r.json() : [])),
      fetch('/api/garde-fous', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        .then(r => (r.ok ? r.json() : {})),
    ]).then(([liste, pref, watches, gf]: [CompteReddit[], { accountId?: string }, Suivi[], { listeNoire?: string[] }]) => {
      setComptes(liste);
      const defaut = liste.find(a => a.id === pref.accountId) ?? liste.find(a => a.status === 'connected') ?? liste[0];
      if (defaut) setCompteId(defaut.id);
      setSuivis(watches);
      const noirs = gf.listeNoire ?? [];
      setListeNoire(noirs);
      // Dernière sélection, limitée aux subreddits encore suivis et autorisés
      try {
        const noms = new Set(watches.map(w => w.subreddit.name));
        const memo: string[] = JSON.parse(localStorage.getItem(CLE_SUBS) || '[]');
        setChoisis(memo.filter(n => noms.has(n) && !subredditARisque(n, noirs)).slice(0, MAX_SUBS_PAR_RECHERCHE));
      } catch { /* sélection vide */ }
    }).catch(() => {});
    chargerHistorique();
  }, [chargerHistorique]);

  function changerCompte(id: string) {
    setCompteId(id);
    fetch('/api/tracking/account', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId: id }),
    }).catch(() => {});
  }

  function basculerSub(nom: string) {
    setChoisis(prev => {
      const suivant = prev.includes(nom) ? prev.filter(n => n !== nom) : prev.length < MAX_SUBS_PAR_RECHERCHE ? [...prev, nom] : prev;
      localStorage.setItem(CLE_SUBS, JSON.stringify(suivant));
      return suivant;
    });
  }

  async function chercher() {
    setRecherche(true);
    setErreur('');
    setAvertissements([]);
    setTexteCopie('');
    setCopieOk(null);
    try {
      const res = await fetch('/api/commenter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: compteId || undefined, subreddits: choisis, tri, parSub, maxAgeH }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErreur(data.conseil ? `${data.resume ?? data.error} — ${data.conseil}` : data.error ?? 'Erreur');
        if (Array.isArray(data.erreurs)) setAvertissements(data.erreurs);
        return;
      }
      setPosts(data.posts);
      setCoches(new Set(data.posts.map((p: PostACommenter) => p.id)));
      setAvertissements(data.erreurs ?? []);
      if (data.arret) setErreur(`Recherche arrêtée par Reddit : ${data.arret}. Résultats partiels.`);
    } catch (e) {
      setErreur(String(e));
    } finally {
      setRecherche(false);
    }
  }

  async function marquer(liste: Array<Pick<PostACommenter, 'id' | 'subreddit' | 'titre' | 'url' | 'auteur'>>, status: Cible['status']) {
    await fetch('/api/commenter', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, posts: liste }),
    }).catch(() => {});
    const ids = new Set(liste.map(p => p.id));
    setPosts(prev => prev.filter(p => !ids.has(p.id)));
    setCoches(prev => new Set([...prev].filter(id => !ids.has(id))));
    chargerHistorique();
  }

  async function envoyer(liste: PostACommenter[]) {
    if (liste.length === 0) return;
    const texte = messagePourEnvoi(liste);
    const ok = await copier(texte);
    setTexteCopie(texte);
    setCopieOk(ok);
    await marquer(liste, 'envoye');
  }

  async function changerStatut(c: Cible, status: Cible['status']) {
    await marquer([{ id: c.postId, subreddit: c.subreddit, titre: c.title, url: c.url, auteur: c.author }], status);
  }

  const parSubreddit = useMemo(() => {
    const groupes = new Map<string, PostACommenter[]>();
    for (const p of posts) groupes.set(p.subreddit, [...(groupes.get(p.subreddit) ?? []), p]);
    return [...groupes.entries()];
  }, [posts]);

  const selection = posts.filter(p => coches.has(p.id));
  const compteChoisi = comptes.find(a => a.id === compteId);
  const envoyesAujourdhui = historique.filter(c => new Date(c.updatedAt).toDateString() === new Date().toDateString() && c.status !== 'ignore').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <MessageSquare className="h-7 w-7" /> À commenter
          </h2>
          <p className="text-muted-foreground">
            Posts récents où un commentaire a des chances d&apos;être vu. Copiez les liens et envoyez-les : les commentaires
            sont écrits à la main, l&apos;app ne commente jamais.
          </p>
        </div>
        <div className="space-y-1">
          <label htmlFor="compte-commenter" className="text-sm font-medium">Compte Reddit utilisé</label>
          {comptes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun compte : ajoutez-en un dans <a href="/accounts" className="text-primary underline">Comptes</a>.
            </p>
          ) : (
            <>
              <select id="compte-commenter" value={compteId} onChange={e => changerCompte(e.target.value)} className={`${selectClasse} min-w-[14rem]`}>
                {comptes.map(a => (
                  <option key={a.id} value={a.id}>u/{a.username}{a.status === 'connected' ? '' : ' (déconnecté)'}</option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Sert à lire Reddit ; ses propres posts sont exclus.
                {compteChoisi && compteChoisi.status !== 'connected' && (
                  <span className="block text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="h-3 w-3 inline mr-1" />Compte déconnecté.
                  </span>
                )}
              </p>
            </>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Subreddits ({choisis.length}/{MAX_SUBS_PAR_RECHERCHE})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {suivis.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun subreddit suivi : ajoutez-en dans <a href="/tracking" className="text-primary underline">Tracking</a>.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {suivis.map(w => {
                const nom = w.subreddit.name;
                const risque = subredditARisque(nom, listeNoire);
                const actif = choisis.includes(nom);
                const plein = !actif && choisis.length >= MAX_SUBS_PAR_RECHERCHE;
                return (
                  <label
                    key={w.id}
                    title={risque ? `Liste noire (« ${risque} »)` : plein ? `${MAX_SUBS_PAR_RECHERCHE} subreddits au plus` : undefined}
                    className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm ${actif ? 'border-primary bg-primary/10' : ''} ${risque || plein ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                  >
                    <input type="checkbox" checked={actif} disabled={!!risque || plein} onChange={() => basculerSub(nom)} />
                    r/{nom}
                    {w.subreddit.isNsfw && <Badge variant="outline" className="text-[10px] px-1">NSFW</Badge>}
                    {risque && <Badge variant="destructive" className="text-[10px] px-1">À risque</Badge>}
                  </label>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1">
              <label htmlFor="tri" className="text-sm font-medium">Tri</label>
              <select id="tri" value={tri} onChange={e => setTri(e.target.value as TriPosts)} className={selectClasse}>
                {TRIS_POSTS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="par-sub" className="text-sm font-medium">Posts par subreddit</label>
              <select id="par-sub" value={parSub} onChange={e => setParSub(Number(e.target.value))} className={selectClasse}>
                {[1, 2, 3, 5].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="age" className="text-sm font-medium">Publiés depuis</label>
              <select id="age" value={maxAgeH} onChange={e => setMaxAgeH(Number(e.target.value))} className={selectClasse}>
                {[6, 12, 24, 48].map(h => <option key={h} value={h}>{h} h</option>)}
              </select>
            </div>
            <Button onClick={chercher} disabled={recherche || choisis.length === 0 || !compteId}>
              {recherche ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Search className="h-4 w-4 mr-2" />}
              Trouver des posts
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Une requête par subreddit, une recherche par minute au plus (IP partagée). Les posts déjà envoyés ou ignorés ne
            reviennent pas.
          </p>
          {erreur && <p className="text-sm text-destructive" role="alert">{erreur}</p>}
          {avertissements.length > 0 && (
            <ul className="text-xs text-amber-600 dark:text-amber-400 space-y-0.5">
              {avertissements.map(a => <li key={a.subreddit}>r/{a.subreddit} : {a.message}</li>)}
            </ul>
          )}
        </CardContent>
      </Card>

      {(posts.length > 0 || texteCopie) && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <CardTitle className="text-base">Posts proposés ({posts.length})</CardTitle>
            {posts.length > 0 && (
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setCoches(coches.size === posts.length ? new Set() : new Set(posts.map(p => p.id)))}>
                  {coches.size === posts.length ? 'Tout décocher' : 'Tout cocher'}
                </Button>
                <Button size="sm" onClick={() => envoyer(selection)} disabled={selection.length === 0}>
                  <Copy className="h-4 w-4 mr-2" /> Copier la sélection ({selection.length})
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            {texteCopie && (
              <div className="space-y-2 rounded-md border bg-muted/40 p-3">
                <p className="text-sm font-medium flex items-center gap-2">
                  {copieOk ? <><Check className="h-4 w-4 text-green-600" /> Copié : collez-le dans Telegram ou WhatsApp.</>
                    : <><AlertTriangle className="h-4 w-4 text-amber-600" /> Copie automatique impossible : sélectionnez le texte ci-dessous et copiez-le.</>}
                </p>
                <textarea readOnly value={texteCopie} rows={Math.min(12, texteCopie.split('\n').length + 1)}
                  onFocus={e => e.currentTarget.select()}
                  className="w-full rounded-md border border-input bg-background p-2 text-xs font-mono" />
              </div>
            )}
            {posts.length === 0 && <p className="text-sm text-muted-foreground">Tous les posts proposés ont été traités.</p>}
            {parSubreddit.map(([sub, liste]) => (
              <div key={sub} className="space-y-2">
                <h3 className="text-sm font-semibold">r/{sub}</h3>
                {liste.map(p => (
                  <div key={p.id} className="flex items-start gap-3 rounded-md border p-3">
                    <input
                      type="checkbox"
                      className="mt-1"
                      aria-label={`Sélectionner « ${p.titre} »`}
                      checked={coches.has(p.id)}
                      onChange={() => setCoches(prev => {
                        const s = new Set(prev);
                        if (s.has(p.id)) s.delete(p.id); else s.add(p.id);
                        return s;
                      })}
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline break-words">
                        {p.titre} <ExternalLink className="h-3 w-3 inline" />
                      </a>
                      <p className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 items-center">
                        <span>{p.score} votes</span>
                        <span>{p.commentaires} commentaire{p.commentaires > 1 ? 's' : ''}</span>
                        <span>{depuis(p.creeLe)}</span>
                        <span>u/{p.auteur}</span>
                        {p.flair && <Badge variant="outline" className="text-[10px] px-1">{p.flair}</Badge>}
                        {p.nsfw && <Badge variant="outline" className="text-[10px] px-1">NSFW</Badge>}
                      </p>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      <Button variant="outline" size="sm" onClick={() => envoyer([p])}>
                        <Copy className="h-3 w-3 mr-1" /> Copier
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => marquer([p], 'ignore')}>
                        <EyeOff className="h-3 w-3 mr-1" /> Ignorer
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="border-blue-200 dark:border-blue-900">
        <CardContent className="pt-6 text-sm space-y-1">
          <p className="font-medium flex items-center gap-2"><Info className="h-4 w-4" /> Pour que les commentaires aident le compte</p>
          <ul className="list-disc pl-6 text-muted-foreground space-y-0.5">
            <li>Un vrai commentaire en rapport avec le post (pas de « nice », pas de copier-coller d&apos;un post à l&apos;autre).</li>
            <li>Jamais de lien, de Telegram ni d&apos;autopromo dans les commentaires : c&apos;est le bio et les posts qui s&apos;en chargent.</li>
            <li>3 à 5 commentaires par jour, étalés dans la journée, plutôt que 20 d&apos;un coup.</li>
            <li>Une fois commenté, marquez le post « Commenté » ci-dessous pour garder le fil.</li>
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base flex items-center gap-2"><History className="h-4 w-4" /> Suivi (7 derniers jours)</CardTitle>
          <span className="text-xs text-muted-foreground">{envoyesAujourdhui} envoyé{envoyesAujourdhui > 1 ? 's' : ''} aujourd&apos;hui</span>
        </CardHeader>
        <CardContent>
          {historique.length === 0 ? (
            <p className="text-sm text-muted-foreground">Rien pour l&apos;instant.</p>
          ) : (
            <ul className="divide-y">
              {historique.map(c => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <Badge variant={STATUTS[c.status].variant}>{STATUTS[c.status].label}</Badge>
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-0 truncate hover:underline">
                    <span className="text-muted-foreground">r/{c.subreddit}</span> — {c.title}
                  </a>
                  <span className="text-xs text-muted-foreground">{depuis(new Date(c.updatedAt).getTime())}</span>
                  <select
                    aria-label="Changer le statut"
                    value={c.status}
                    onChange={e => changerStatut(c, e.target.value as Cible['status'])}
                    className="h-8 rounded-md border border-input bg-background text-foreground px-2 text-xs"
                  >
                    {Object.entries(STATUTS).map(([v, s]) => <option key={v} value={v}>{s.label}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
