'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Send, Loader2, ExternalLink, AlertCircle, CheckCircle2 } from 'lucide-react';
import { type CtaMode } from '@/lib/cta';
import { CtaField } from '@/components/CtaField';
import { ImagePicker } from '@/components/ImagePicker';
import { GardeFousInfo } from '@/components/GardeFousInfo';
import { subredditARisque } from '@/lib/garde-fous';
import { CampaignLiveBanner, type LiveProgress } from '@/components/CampaignLiveBanner';

type Account = {
  id: string;
  username: string;
  status: string;
  ctaText: string;
  telegramUrl: string;
  telegramUsername: string;
};

type SubSuivi = { name: string; subscribers: number; postType: string; isNsfw: boolean; isAccessible: boolean };

type PublishResult = {
  notes?: string[];
  success: boolean;
  publishedUrl: string;
  error: string;
  cta?: { placement: 'body' | 'comment' | 'none'; raison: string; risque: boolean; ok: boolean; error: string } | null;
};

export default function PublishPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [suivis, setSuivis] = useState<SubSuivi[]>([]);
  const [listeNoire, setListeNoire] = useState<string[]>([]);
  const [accountId, setAccountId] = useState('');
  const [subreddit, setSubreddit] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');
  const [type, setType] = useState<'text' | 'link' | 'image'>('text');
  const [imagePath, setImagePath] = useState('');
  // Suivi de la publication en cours : pause manuelle (image à ajouter, CAPTCHA)
  const [suivi, setSuivi] = useState<LiveProgress | null>(null);
  const publishIdRef = useRef('');
  const [nsfw, setNsfw] = useState(false);
  const [ctaText, setCtaText] = useState('');
  const [ctaMode, setCtaMode] = useState<CtaMode>('auto');
  const [ctaPerso, setCtaPerso] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PublishResult | null>(null);

  useEffect(() => {
    fetch('/api/accounts')
      .then((r) => r.json())
      .then((data) => {
        setAccounts(data);
        if (data.length > 0) setAccountId(data[0].id);
      });
    // Subreddits suivis (Tracking), proposés dans la liste
    fetch('/api/tracking')
      .then((r) => (r.ok ? r.json() : []))
      .then((watches: Array<{ subreddit: SubSuivi }>) => {
        const subs = watches.map((w) => w.subreddit).filter((x) => x && x.isAccessible !== false);
        subs.sort((a, b) => a.name.localeCompare(b.name));
        setSuivis(subs);
      })
      .catch(() => {});
  }, []);

  const subChoisi = suivis.find((x) => x.name.toLowerCase() === subreddit.trim().toLowerCase());
  const motRisque = subreddit.trim() ? subredditARisque(subreddit, listeNoire) : null;

  // Pendant la publication : l'outil attend-il une action manuelle dans Chrome ?
  useEffect(() => {
    if (!loading) { setSuivi(null); return; }
    const t = setInterval(async () => {
      try {
        const res = await fetch(`/api/publish/attente?id=${publishIdRef.current}`);
        if (res.ok) setSuivi(await res.json());
      } catch {}
    }, 3000);
    return () => clearInterval(t);
  }, [loading]);

  async function actionAttente(action: 'continuer' | 'annuler') {
    await fetch('/api/publish/attente', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: publishIdRef.current, action }),
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accountId || !subreddit || !title) return;
    if (type === 'image' && !imagePath) return;

    publishIdRef.current = `pub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId, subreddit, title, content, url, type, nsfw,
          imagePath: type === 'image' ? imagePath : '',
          publishId: publishIdRef.current,
          ctaText: ctaPerso ? ctaText : '', ctaMode,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setResult(data);
      } else {
        setResult({ success: false, publishedUrl: '', error: data.error || 'Erreur inconnue' });
      }
    } catch {
      setResult({ success: false, publishedUrl: '', error: 'Erreur de connexion au serveur' });
    } finally {
      setLoading(false);
    }
  }

  const connectedAccounts = accounts.filter((a) => a.status === 'connected');

  return (
    <div className="space-y-6 w-full">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Publier</h2>
        <p className="text-muted-foreground">
          Publication rapide sur un subreddit
        </p>
      </div>

      {loading && suivi?.attente && (
        <CampaignLiveBanner
          progress={suivi}
          campaignName={`Publication r/${subreddit}`}
          quoi="La publication"
          onContinuer={() => actionAttente('continuer')}
          onAnnuler={() => actionAttente('annuler')}
        />
      )}

      {result && (
        <Card className={result.success ? 'border-green-500/50' : 'border-destructive/50'}>
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              {result.success ? (
                <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <p className="font-medium">
                  {result.success ? 'Publication réussie !' : 'Échec de la publication'}
                </p>
                {result.success && result.publishedUrl && (
                  <a
                    href={result.publishedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline inline-flex items-center gap-1"
                  >
                    Voir le post <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {!result.success && result.error && (
                  <p className="text-sm text-destructive">{result.error}</p>
                )}
                {result.notes?.map((n, i) => (
                  <p key={i} className="text-sm text-amber-600 dark:text-amber-400">{n}</p>
                ))}
                {result.success && result.cta && result.cta.placement !== 'none' && (
                  <p className={`text-sm ${result.cta.ok && !result.cta.risque ? 'text-muted-foreground' : 'text-amber-600 dark:text-amber-400'}`}>
                    {result.cta.ok
                      ? `CTA ${result.cta.placement === 'body' ? 'placé dans le corps du post' : 'posté en commentaire'} — ${result.cta.raison}.`
                      : `CTA non posté : ${result.cta.error}`}
                    {result.cta.risque && ' ⚠ Les règles du subreddit semblent interdire la promo à cet endroit aussi.'}
                  </p>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Nouvelle publication</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Compte Reddit *</label>
              {accounts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Aucun compte Reddit. Ajoutez-en un dans{' '}
                  <a href="/accounts" className="text-primary hover:underline">Comptes Reddit</a>.
                </p>
              ) : (
                <>
                  <Select
                    value={accountId}
                    onChange={setAccountId}
                    options={accounts.map((a) => ({
                      value: a.id,
                      label: `u/${a.username} ${a.status === 'connected' ? '(connecté)' : '(déconnecté)'}`,
                    }))}
                    required
                  />
                  {accountId && (
                    <GardeFousInfo
                      accountId={accountId}
                      titres={title.trim() ? [title.trim()] : []}
                      imagePath={type === 'image' ? imagePath : ''}
                      onDonnees={(d) => setListeNoire(d.listeNoire)}
                    />
                  )}
                  {accountId && accounts.find((a) => a.id === accountId)?.status !== 'connected' && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Ce compte n&apos;est pas connecté. Connectez-vous d&apos;abord via la page Comptes Reddit.
                    </p>
                  )}
                </>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Communauté (subreddit) *</label>
              {suivis.length > 0 && (
                <select
                  value={subChoisi ? subChoisi.name : ''}
                  onChange={(e) => e.target.value && setSubreddit(e.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <option value="">— Choisir parmi les subreddits suivis ({suivis.length}) —</option>
                  {suivis.map((x) => (
                    <option key={x.name} value={x.name} disabled={!!subredditARisque(x.name, listeNoire)}>
                      r/{x.name} · {x.subscribers.toLocaleString('fr-FR')} abonnés
                      {x.isNsfw ? ' · NSFW' : ''}
                      {x.postType === 'self' ? ' · texte seul' : x.postType === 'link' ? ' · liens/images' : ''}
                    </option>
                  ))}
                </select>
              )}
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">r/</span>
                <Input
                  value={subreddit}
                  onChange={(e) => setSubreddit(e.target.value.replace(/^r\//, ''))}
                  placeholder={suivis.length > 0 ? 'ou tapez un autre nom' : 'webdev'}
                  required
                  className="flex-1"
                />
              </div>
              {motRisque && (
                <p className="text-xs font-medium text-destructive">
                  ⚠ r/{subreddit} contient « {motRisque} » (liste noire) : subreddit à risque pour le compte, il est déconseillé d&apos;y publier.
                </p>
              )}
              {subChoisi?.postType === 'self' && type !== 'text' && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  r/{subChoisi.name} n&apos;accepte que les posts texte : {type === 'image' ? "l'image" : 'le lien'} ne pourra pas être publié.
                </p>
              )}
              {subChoisi?.postType === 'link' && type === 'text' && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  r/{subChoisi.name} n&apos;accepte que les liens et images : choisissez le type Image ou Lien.
                </p>
              )}
              {subChoisi && (subChoisi.isNsfw ? !nsfw : nsfw) && (
                <p className="text-xs text-muted-foreground">
                  {subChoisi.isNsfw
                    ? `r/${subChoisi.name} est un subreddit NSFW : Reddit y marque les posts 18+ de toute façon.`
                    : `r/${subChoisi.name} n'est pas NSFW : vérifiez que la photo y est autorisée avant de cocher NSFW.`}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Type de publication</label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={type === 'text' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setType('text')}
                >
                  Texte
                </Button>
                <Button
                  type="button"
                  variant={type === 'image' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setType('image')}
                >
                  Image
                </Button>
                <Button
                  type="button"
                  variant={type === 'link' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setType('link')}
                >
                  Lien
                </Button>
              </div>
            </div>

            {type === 'image' && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Image *</label>
                <ImagePicker value={imagePath} onChange={setImagePath} disabled={loading} />
                <p className="text-xs text-muted-foreground">
                  Si Reddit n&apos;accepte pas l&apos;image automatiquement, la publication se met en pause avec Chrome ouvert
                  (écran distant) : ajoutez l&apos;image à la main puis cliquez « Continuer ». Le post ne part jamais sans l&apos;image.
                </p>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium">Titre *</label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Titre de votre publication"
                maxLength={300}
                required
              />
              <p className="text-xs text-muted-foreground">{title.length}/300 caractères</p>
            </div>

            {(type === 'text' || type === 'image') && (
              <div className="space-y-2">
                <label className="text-sm font-medium">{type === 'image' ? "Texte sous l'image" : 'Contenu'}</label>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="flex w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[150px]"
                  placeholder={type === 'image' ? "Texte affiché sous l'image (optionnel, si le subreddit l'accepte)" : 'Contenu de votre post (optionnel pour les posts texte)'}
                />
              </div>
            )}

            {type === 'link' && (
              <div className="space-y-2">
                <label className="text-sm font-medium">URL *</label>
                <Input
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  type="url"
                  placeholder="https://example.com"
                  required={type === 'link'}
                />
              </div>
            )}

            <CtaField
              compte={accounts.find((a) => a.id === accountId)}
              cible="post"
              mode={ctaMode}
              onMode={setCtaMode}
              perso={ctaPerso}
              onPerso={setCtaPerso}
              texte={ctaText}
              onTexte={setCtaText}
            />
            <p className="-mt-2 text-xs text-muted-foreground">
              Automatique : dans le corps du post, ou en premier commentaire si les règles du subreddit interdisent la promo / les comptes
              ou n&apos;acceptent pas de texte.
            </p>

            <div className="space-y-1 rounded-lg border p-3">
              <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={nsfw}
                  onChange={(e) => setNsfw(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Marquer NSFW (18+)
              </label>
              <p className="text-xs text-muted-foreground">
                À cocher si le post renvoie vers du contenu payant ou adulte. Si le tag ne peut pas être activé,
                la publication est annulée.
              </p>
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={loading || !accountId || !subreddit || !title || (type === 'image' && !imagePath)}
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Publication en cours...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Publier sur r/{subreddit || '...'}
                </>
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {connectedAccounts.length > 0 && (
        <div className="text-xs text-muted-foreground">
          <p>{connectedAccounts.length} compte{connectedAccounts.length > 1 ? 's' : ''} connecté{connectedAccounts.length > 1 ? 's' : ''} disponible{connectedAccounts.length > 1 ? 's' : ''}</p>
        </div>
      )}
    </div>
  );
}
