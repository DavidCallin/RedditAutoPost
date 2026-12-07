import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { Textarea } from '@renderer/components/ui/textarea';
import { Badge } from '@renderer/components/ui/badge';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import type { RedditAccount } from '@shared/types/index';
import { Send, Loader2, ExternalLink, AlertCircle, CheckCircle2 } from 'lucide-react';

type PublishResult = {
  success: boolean;
  publishedUrl?: string;
  error?: string;
};

export function PublishPage() {
  const [accounts, setAccounts] = useState<RedditAccount[]>([]);
  const [accountId, setAccountId] = useState('');
  const [subreddit, setSubreddit] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');
  const [type, setType] = useState<'text' | 'link'>('text');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PublishResult | null>(null);

  useEffect(() => {
    ipc<RedditAccount[]>(IPC_CHANNELS.ACCOUNTS_LIST).then((data) => {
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
      const data = await ipc<PublishResult>(IPC_CHANNELS.PUBLISH_DIRECT, {
        accountId,
        subreddit,
        title,
        content,
        url,
        type,
      });
      setResult(data);
      if (data.success) {
        showToast({ title: 'Publication réussie', description: `Publié sur r/${subreddit}` });
      } else {
        showToast({ title: 'Échec', description: data.error || 'Erreur inconnue', variant: 'destructive' });
      }
    } catch (err) {
      const error = String(err);
      setResult({ success: false, error });
      showToast({ title: 'Erreur', description: error, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }

  const selectedAccount = accounts.find((a) => a.id === accountId);

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Publier</h2>
        <p className="text-muted-foreground">Publication rapide sur un subreddit</p>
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
                  <p className="text-sm text-muted-foreground break-all">{result.publishedUrl}</p>
                )}
                {!result.success && result.error && (
                  <p className="text-sm text-destructive">{result.error}</p>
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
                  Aucun compte Reddit. Ajoutez-en un dans Comptes Reddit.
                </p>
              ) : (
                <>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    required
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        u/{a.username} ({a.status === 'connected' ? 'connecté' : a.status === 'expired' ? 'expiré' : 'déconnecté'})
                      </option>
                    ))}
                  </select>
                  {selectedAccount && selectedAccount.status !== 'connected' && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Ce compte n'est pas connecté. Connectez-vous d'abord via la page Comptes Reddit.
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
                <Textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Contenu de votre post (optionnel)"
                  className="min-h-[150px]"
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
    </div>
  );
}
