'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  CheckSquare, Square, CheckCircle2, AlertTriangle, Loader2,
} from 'lucide-react';
import {
  deciderPlacementCta, resoudreCta, evaluerPromo, passeFiltrePromo, FILTRES_PROMO,
  type CtaMode, type FiltrePromo,
} from '@/lib/cta';
import { PromoBadge } from '@/components/PromoBadge';
import { CtaField } from '@/components/CtaField';
import { ImagePicker } from '@/components/ImagePicker';
import { GardeFousInfo } from '@/components/GardeFousInfo';
import { subredditARisque, titresCampagne } from '@/lib/garde-fous';

interface TrackedSubreddit {
  id: string;
  subreddit: {
    id: string;
    name: string;
    subscribers: number | null;
    postType: string;
    flairRequired: boolean;
    titleRequired: string;
    isNsfw: boolean;
    isAccessible: boolean;
    rules: string;
    postingRules: string;
  };
}

interface Account {
  id: string;
  username: string;
  status: string;
  ctaText: string;
  telegramUrl: string;
  telegramUsername: string;
}

export default function NewCampaignPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [trackedSubs, setTrackedSubs] = useState<TrackedSubreddit[]>([]);
  const [selectedSubs, setSelectedSubs] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [accountId, setAccountId] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');
  const [imagePath, setImagePath] = useState('');
  const [nsfw, setNsfw] = useState(false);
  const [ctaText, setCtaText] = useState('');
  const [ctaMode, setCtaMode] = useState<CtaMode>('auto');
  const [ctaPerso, setCtaPerso] = useState(false);
  const [promoFiltre, setPromoFiltre] = useState<FiltrePromo>('all');
  const [mode, setMode] = useState('manual');
  const [listeNoire, setListeNoire] = useState<string[]>([]);

  useEffect(() => {
    async function load() {
      try {
        const [accRes, trackRes] = await Promise.all([
          fetch('/api/accounts'),
          fetch('/api/tracking'),
        ]);
        if (accRes.ok) {
          const data = await accRes.json();
          setAccounts(data);
          if (data.length > 0) setAccountId(data[0].id);
        }
        if (trackRes.ok) {
          setTrackedSubs(await trackRes.json());
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  // Subreddits affichés selon le filtre « Promo / CTA » (règles de chaque subreddit)
  const visibleSubs = trackedSubs.filter(t => passeFiltrePromo(evaluerPromo(t.subreddit).niveau, promoFiltre));
  // Subreddits de la liste noire : affichés mais non sélectionnables
  const risque = (nom: string) => subredditARisque(nom, listeNoire);
  const selectionnables = visibleSubs.filter(t => !risque(t.subreddit.name));
  const titres = titresCampagne(title).filter(Boolean);

  function changerFiltrePromo(f: FiltrePromo) {
    setPromoFiltre(f);
    // Désélectionner les subreddits masqués par le filtre
    setSelectedSubs(prev => new Set([...prev].filter(id => {
      const t = trackedSubs.find(x => x.subreddit.id === id);
      return t ? passeFiltrePromo(evaluerPromo(t.subreddit).niveau, f) : false;
    })));
  }

  function toggleSub(subId: string) {
    const t = trackedSubs.find(x => x.subreddit.id === subId);
    if (t && risque(t.subreddit.name) && !selectedSubs.has(subId)) return;
    setSelectedSubs(prev => {
      const next = new Set(prev);
      if (next.has(subId)) next.delete(subId);
      else next.add(subId);
      return next;
    });
  }

  function selectAll() {
    if (allSelected) {
      setSelectedSubs(new Set());
    } else {
      setSelectedSubs(new Set(selectionnables.map(t => t.subreddit.id)));
    }
  }

  function parseJson(json: string, fallback: any = []) {
    try { return JSON.parse(json); } catch { return fallback; }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError('Le nom est requis'); return; }
    if (selectedSubs.size === 0) { setError('Sélectionnez au moins un subreddit'); return; }
    const tropLong = titresCampagne(title).find(t => t.length > 300);
    if (tropLong) { setError(`Titre trop long (300 caractères max) : « ${tropLong.slice(0, 60)}… »`); return; }

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description,
          accountId: accountId || null,
          title,
          content,
          url,
          imagePath,
          nsfw,
          ctaText: ctaPerso ? ctaText : '',
          ctaMode,
          mode,
          subredditIds: Array.from(selectedSubs),
        }),
      });
      if (res.ok) {
        router.push('/campaigns');
      } else {
        const data = await res.json();
        setError(data.error || 'Erreur lors de la création');
      }
    } catch {
      setError('Erreur de connexion');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted-foreground">Chargement...</p>
      </div>
    );
  }

  const allSelected = selectionnables.length > 0 && selectionnables.every(t => selectedSubs.has(t.subreddit.id));
  const nsfwSubSelected = trackedSubs.some(t => t.subreddit.isNsfw && selectedSubs.has(t.subreddit.id));

  const compte = accounts.find(a => a.id === accountId) || null;
  const ctaResolu = ctaMode === 'none' ? '' : resoudreCta(compte, ctaPerso ? ctaText : '');
  const ctaRisque = ctaResolu
    ? trackedSubs
        .filter(t => selectedSubs.has(t.subreddit.id) && deciderPlacementCta(t.subreddit, ctaMode, ctaResolu).risque)
        .map(t => t.subreddit.name)
    : [];

  return (
    <div className="w-full">
      <h2 className="text-3xl font-bold tracking-tight mb-6">Nouvelle campagne</h2>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Détails */}
        <Card>
          <CardHeader><CardTitle>Détails de la campagne</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Nom *</label>
              <Input value={name} onChange={e => setName(e.target.value)} required placeholder="Ma campagne" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Description</label>
              <textarea
                value={description}
                onChange={e => setDescription(e.target.value)}
                className="flex w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[80px]"
                placeholder="Description optionnelle"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Compte Reddit</label>
                <select
                  value={accountId}
                  onChange={e => setAccountId(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="">Aucun</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>{a.username}</option>
                  ))}
                </select>
                {accountId && (
                  <GardeFousInfo
                    accountId={accountId}
                    titres={titres}
                    imagePath={imagePath}
                    nbPosts={selectedSubs.size}
                    onDonnees={d => setListeNoire(d.listeNoire)}
                  />
                )}
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Mode</label>
                <select
                  value={mode}
                  onChange={e => setMode(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="manual">Manuel — je clique « Publier »</option>
                  <option value="automatic">Automatique</option>
                </select>
                <p className="text-xs text-muted-foreground">
                  {mode === 'manual'
                    ? 'Le bot ouvre chaque subreddit et remplit le formulaire (titre, image, texte, NSFW), puis attend que vous cliquiez « Publier » dans Chrome (écran distant). Délai réglable dans Paramètres avancés (5 min par défaut).'
                    : 'Le bot remplit et publie tout seul.'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Sélection de subreddits */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Subreddits cibles</CardTitle>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">{selectedSubs.size}/{visibleSubs.length} sélectionné{selectedSubs.size !== 1 ? 's' : ''}</span>
                <Button type="button" variant="outline" size="sm" onClick={selectAll}>
                  {allSelected ? <CheckSquare className="h-4 w-4 mr-1" /> : <Square className="h-4 w-4 mr-1" />}
                  {allSelected ? 'Désélectionner tout' : 'Tout sélectionner'}
                </Button>
              </div>
            </div>
            {trackedSubs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <label htmlFor="filtre-promo" className="text-sm font-medium">Promo / CTA :</label>
                <select
                  id="filtre-promo"
                  value={promoFiltre}
                  onChange={e => changerFiltrePromo(e.target.value as FiltrePromo)}
                  className="h-8 rounded-md border border-input bg-background text-foreground px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  {FILTRES_PROMO.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
                {promoFiltre !== 'all' && (
                  <span className="text-xs text-muted-foreground">
                    {trackedSubs.length - visibleSubs.length} masqué{trackedSubs.length - visibleSubs.length > 1 ? 's' : ''} (règles contre la promo ou pas encore vérifiées)
                  </span>
                )}
              </div>
            )}
          </CardHeader>
          <CardContent>
            {trackedSubs.length > 0 && visibleSubs.length === 0 && (
              <div className="text-center py-6 text-muted-foreground text-sm">
                Aucun subreddit suivi n&apos;accepte la promo selon ses règles. Utilisez le filtre « Promo / CTA » du
                <a href="/tracking" className="text-primary underline mx-1">Tracking auto</a>pour en trouver.
              </div>
            )}
            {trackedSubs.length === 0 ? (
              <div className="text-center py-6 text-muted-foreground">
                <p>Aucun subreddit suivi.</p>
                <p className="text-sm mt-1">Allez dans <a href="/tracking" className="text-primary underline">Tracking</a> pour ajouter des subreddits.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {visibleSubs.map(t => {
                  const isSelected = selectedSubs.has(t.subreddit.id);
                  const motRisque = risque(t.subreddit.name);
                  const promo = evaluerPromo(t.subreddit);
                  const titleReq = parseJson(t.subreddit.titleRequired);
                  const ctaSub = ctaResolu ? deciderPlacementCta(t.subreddit, ctaMode, ctaResolu) : null;

                  return (
                    <div
                      key={t.subreddit.id}
                      onClick={() => toggleSub(t.subreddit.id)}
                      className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                        motRisque && !isSelected ? 'cursor-not-allowed opacity-60 border-border'
                          : isSelected ? 'cursor-pointer border-primary bg-primary/5' : 'cursor-pointer border-border hover:bg-muted/50'
                      }`}
                      title={motRisque ? `Subreddit à risque (mot-clé « ${motRisque} » de la liste noire) : non sélectionnable` : undefined}
                    >
                      <div className="flex items-center gap-3">
                        {isSelected ? (
                          <CheckCircle2 className="h-5 w-5 text-primary flex-shrink-0" />
                        ) : (
                          <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30 flex-shrink-0" />
                        )}
                        <div>
                          <span className="font-medium">r/{t.subreddit.name}</span>
                          <div className="flex items-center gap-2 mt-0.5">
                            {t.subreddit.subscribers && (
                              <span className="text-xs text-muted-foreground">
                                {t.subreddit.subscribers.toLocaleString('fr-FR')} abonnés
                              </span>
                            )}
                            {t.subreddit.isNsfw && <Badge variant="destructive" className="text-[10px]">NSFW</Badge>}
                            {motRisque && <Badge variant="warning" className="text-[10px]">À risque · {motRisque}</Badge>}
                            <PromoBadge niveau={promo.niveau} raison={promo.raison} explicite={promo.explicite} />
                            {t.subreddit.postType !== 'any' && (
                              <Badge variant="outline" className="text-[10px]">
                                {t.subreddit.postType === 'self' ? 'Texte seul' : 'Lien seul'}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {t.subreddit.flairRequired && (
                          <Badge variant="warning" className="text-[10px]">
                            <AlertTriangle className="h-3 w-3 mr-1" />Flair requis
                          </Badge>
                        )}
                        {titleReq.length > 0 && (
                          <Badge variant="outline" className="text-[10px]">
                            Titre: {titleReq.join(', ')}
                          </Badge>
                        )}
                        {ctaSub && ctaSub.placement !== 'none' && (
                          <span title={ctaSub.raison + (ctaSub.sansEmojis ? ' · emojis retirés (règle du subreddit)' : '')}>
                            <Badge variant={ctaSub.risque ? 'warning' : 'secondary'} className="text-[10px]">
                              {ctaSub.risque && <AlertTriangle className="h-3 w-3 mr-1" />}
                              CTA : {ctaSub.placement === 'body' ? 'dans le post' : 'en commentaire'}
                            </Badge>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Contenu de la publication */}
        <Card>
          <CardHeader><CardTitle>Contenu de la publication</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Le titre et le contenu seront automatiquement adaptés aux règles de chaque subreddit sélectionné.
            </p>
            <div className="space-y-2">
              <label className="text-sm font-medium">Titres du post (un par ligne)</label>
              <textarea
                value={title}
                onChange={e => setTitle(e.target.value)}
                rows={Math.min(8, Math.max(3, titres.length + 1))}
                className="flex w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder={'Would you say hi if you saw me like this?\nPink top, ginger hair and a smile just for you\n…'}
              />
              <p className="text-xs text-muted-foreground">
                {titres.length > 1
                  ? `${titres.length} titres, utilisés à tour de rôle d'un subreddit à l'autre.`
                  : 'Mettez plusieurs titres, un par ligne : Reddit repère le même titre publié dans plusieurs subreddits.'}
                {' '}300 caractères max par titre.
              </p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Contenu</label>
              <textarea
                value={content}
                onChange={e => setContent(e.target.value)}
                className="flex w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[120px]"
                placeholder="Contenu du post"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">URL (pour posts lien)</label>
              <Input
                value={url}
                onChange={e => setUrl(e.target.value)}
                type="url"
                placeholder="https://example.com"
              />
              <p className="text-xs text-muted-foreground">
                Publie un post « lien » vers cette adresse. Pour une campagne photo, laissez vide : mettez le lien
                Telegram dans le contenu ou le premier commentaire.
              </p>
              {url.trim() && imagePath && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3 w-3 inline mr-1" />
                  Image et URL renseignées : c&apos;est l&apos;image qui sera publiée, l&apos;URL sera ignorée.
                </p>
              )}
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Image (pour posts image)</label>
              <ImagePicker value={imagePath} onChange={setImagePath} />
            </div>
            <CtaField
              compte={compte}
              cible="campagne"
              mode={ctaMode}
              onMode={setCtaMode}
              perso={ctaPerso}
              onPerso={setCtaPerso}
              texte={ctaText}
              onTexte={setCtaText}
              aideAuto={
                <>
                    <p className="text-xs text-muted-foreground">
                      <strong>Automatique :</strong> le CTA est ajouté dans le corps du post (même quand les posts lien sont interdits).
                      Il passe en premier commentaire quand les règles du subreddit interdisent la promo ou la mention de comptes,
                      quand le subreddit n&apos;accepte pas de texte, ou si le formulaire n&apos;a pas de champ texte.
                      Les emojis sont retirés là où les règles les interdisent. Le placement prévu est indiqué sur chaque subreddit ci-dessus.
                    </p>
                    {ctaRisque.length > 0 && (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="h-3 w-3 inline mr-1" />
                        Les règles de {ctaRisque.map(n => `r/${n}`).join(', ')} semblent interdire la promo aussi à l&apos;endroit prévu
                        (souvent « partout », commentaires compris). Le CTA y sera quand même posté : risque de retrait ou de ban —
                        choisissez « Pas de CTA » ou retirez ces subreddits si besoin.
                      </p>
                    )}
                </>
              }
            />
            <div className="space-y-2 rounded-lg border p-3">
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={nsfw}
                  onChange={e => setNsfw(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Marquer NSFW (18+)
              </label>
              <p className="text-xs text-muted-foreground">
                À cocher pour tout post qui renvoie vers du contenu payant ou adulte. Le tag NSFW est activé
                sur chaque publication ; s&apos;il ne peut pas l&apos;être, la publication est annulée.
              </p>
              {nsfwSubSelected && !nsfw && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3 w-3 inline mr-1" />
                  Des subreddits NSFW sont sélectionnés : pensez à cocher NSFW.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {error && (
          <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md">{error}</div>
        )}

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          {submitting ? 'Création...' : 'Créer la campagne'}
        </Button>
      </form>
    </div>
  );
}
