import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@renderer/components/ui/card';
import { Button } from '@renderer/components/ui/button';
import { Input } from '@renderer/components/ui/input';
import { Label } from '@renderer/components/ui/label';
import { Badge } from '@renderer/components/ui/badge';
import { ipc } from '@renderer/lib/api';
import { IPC_CHANNELS } from '@shared/constants/index';
import { showToast } from '@renderer/components/Toaster';
import { Shield, ArrowLeft, AlertTriangle } from 'lucide-react';

export function AdvancedSettingsPage() {
  const navigate = useNavigate();
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [retryAfter, setRetryAfter] = useState(0);

  async function handleAuth() {
    if (!password) return;
    setVerifying(true);
    setError('');
    try {
      const result = await ipc<{ authenticated: boolean; error?: string; retryAfterMs?: number }>(
        IPC_CHANNELS.ADVANCED_AUTH,
        { password }
      );
      if (result.authenticated) {
        setAuthenticated(true);
        setPassword('');
      } else {
        setError(result.error || 'Mot de passe incorrect.');
        if (result.retryAfterMs) {
          setRetryAfter(Math.ceil(result.retryAfterMs / 1000));
          const interval = setInterval(() => {
            setRetryAfter((prev) => {
              if (prev <= 1) { clearInterval(interval); return 0; }
              return prev - 1;
            });
          }, 1000);
        }
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setVerifying(false);
    }
  }

  if (!authenticated) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <Shield className="h-12 w-12 text-muted-foreground mx-auto mb-2" />
            <CardTitle>Paramètres avancés</CardTitle>
            <CardDescription>Cette section est protégée par mot de passe.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="adv-password">Mot de passe</Label>
              <Input
                id="adv-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAuth()}
                placeholder="Mot de passe administrateur"
                disabled={retryAfter > 0}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {retryAfter > 0 && (
              <p className="text-sm text-muted-foreground">Réessayez dans {retryAfter}s</p>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => navigate('/')}>Retour</Button>
              <Button className="flex-1" onClick={handleAuth} disabled={verifying || !password || retryAfter > 0}>
                {verifying ? 'Vérification...' : 'Accéder'}
              </Button>
            </div>
            <div className="flex items-start gap-2 p-3 rounded-md bg-muted text-xs text-muted-foreground">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <p>
                Le mot de passe est configuré dans le fichier .env de l'application.
                Ce mécanisme masque l'accès mais ne constitue pas une protection contre un utilisateur
                ayant un accès administrateur à cette machine.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Paramètres avancés</h2>
          <p className="text-muted-foreground">Selector Engine et diagnostics</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Selector Engine</CardTitle>
          <CardDescription>
            Stratégies de détection des éléments de l'interface Reddit
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4">
            <div className="flex items-center justify-between p-3 border rounded-md">
              <div>
                <p className="font-medium text-sm">Champ Titre</p>
                <p className="text-xs text-muted-foreground">textarea[name="title"], aria-label, placeholder</p>
              </div>
              <Badge variant="success">Actif</Badge>
            </div>
            <div className="flex items-center justify-between p-3 border rounded-md">
              <div>
                <p className="font-medium text-sm">Champ Contenu</p>
                <p className="text-xs text-muted-foreground">div[contenteditable], aria-label, role=textbox</p>
              </div>
              <Badge variant="success">Actif</Badge>
            </div>
            <div className="flex items-center justify-between p-3 border rounded-md">
              <div>
                <p className="font-medium text-sm">Champ URL</p>
                <p className="text-xs text-muted-foreground">textarea[name="link"], input[type="url"], placeholder</p>
              </div>
              <Badge variant="success">Actif</Badge>
            </div>
            <div className="flex items-center justify-between p-3 border rounded-md">
              <div>
                <p className="font-medium text-sm">Bouton Publier</p>
                <p className="text-xs text-muted-foreground">button avec texte Publier/Post/Poster, role=button</p>
              </div>
              <Badge variant="success">Actif</Badge>
            </div>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" size="sm">Lancer un diagnostic</Button>
            <Button variant="outline" size="sm">Restaurer les paramètres par défaut</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Derniers échecs de détection</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-4">Aucun échec récent.</p>
        </CardContent>
      </Card>
    </div>
  );
}
