'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Send, Loader2, ExternalLink, AlertCircle, CheckCircle2 } from 'lucide-react';
import { type CtaMode } from '@/lib/cta';
import { CtaField } from '@/components/CtaField';

type Account = {
  id: string;
  username: string;
  status: string;
  ctaText: string;
  telegramUrl: string;
  telegramUsername: string;
};

type PublishResult = {
  success: boolean;
  publishedUrl: string;
  error: string;
  cta?: { placement: 'body' | 'comment' | 'none'; raison: string; risque: boolean; ok: boolean; error: string } | null;
};

export default function PublishPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState('');
  const [subreddit, setSubreddit] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');
  const [type, setType] = useState<'text' | 'link'>('text');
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
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!accountId || !subreddit || !title) return;

    setLoading(true);
    setResult(null);

    try {
      const res = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId, subreddit, title, content, url, type, nsfw, ctaText: ctaPerso ? ctaText : '', ctaMode }),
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
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">r/</span>
                <Input
                  value={subreddit}
                  onChange={(e) => setSubreddit(e.target.value.replace(/^r\//, ''))}
                  placeholder="webdev"
                  required
                  className="flex-1"
                />
              </div>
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
                  variant={type === 'link' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setType('link')}
                >
                  Lien
                </Button>
              </div>
            </div>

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

            {type === 'text' && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Contenu</label>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="flex w-full rounded-md border border-input bg-background text-foreground px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring min-h-[150px]"
                  placeholder="Contenu de votre post (optionnel pour les posts texte)"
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
              disabled={loading || !accountId || !subreddit || !title}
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
