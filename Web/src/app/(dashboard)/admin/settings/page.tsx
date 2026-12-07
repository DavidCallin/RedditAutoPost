import { getAppSettings, updateAppSettings } from '@/lib/actions';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const settingsConfig = [
  {
    section: 'Chrome / Navigateur',
    fields: [
      { key: 'chrome.path', label: 'Chemin vers Chrome', placeholder: '/usr/bin/google-chrome', description: 'Chemin absolu vers l\'exécutable Chrome/Chromium' },
      { key: 'chrome.debugPort', label: 'Port de débogage', placeholder: '9222', description: 'Port CDP pour la connexion au navigateur' },
      { key: 'chrome.headless', label: 'Mode headless', placeholder: 'true', description: 'Lancer Chrome sans interface visible (true/false)' },
      { key: 'chrome.profilesDir', label: 'Dossier des profils', placeholder: '~/.config/reddit-assistant/profiles', description: 'Dossier de stockage des profils Chrome' },
    ],
  },
  {
    section: 'Automatisation',
    fields: [
      { key: 'automation.selectorEngine', label: 'Moteur de sélecteurs', placeholder: 'default', description: 'Moteur utilisé pour détecter les éléments Reddit (default, aria, xpath)' },
      { key: 'automation.delayMin', label: 'Délai minimum (ms)', placeholder: '2000', description: 'Délai minimum entre actions' },
      { key: 'automation.delayMax', label: 'Délai maximum (ms)', placeholder: '5000', description: 'Délai maximum entre actions' },
      { key: 'automation.retryAttempts', label: 'Tentatives de retry', placeholder: '3', description: 'Nombre de tentatives en cas d\'échec' },
      { key: 'automation.screenshotOnError', label: 'Screenshot sur erreur', placeholder: 'true', description: 'Capturer un screenshot lors d\'une erreur (true/false)' },
    ],
  },
  {
    section: 'Sécurité',
    fields: [
      { key: 'security.maxAccountsPerUser', label: 'Max comptes par utilisateur', placeholder: '5', description: 'Nombre maximum de comptes Reddit par utilisateur' },
      { key: 'security.maxCampaignsPerDay', label: 'Max campagnes/jour', placeholder: '10', description: 'Nombre maximum de campagnes lancées par jour' },
      { key: 'security.rateLimitMs', label: 'Rate limit (ms)', placeholder: '60000', description: 'Délai minimum entre deux publications sur le même subreddit' },
    ],
  },
  {
    section: 'Application',
    fields: [
      { key: 'app.logLevel', label: 'Niveau de log', placeholder: 'info', description: 'Niveau de journalisation (debug, info, warn, error)' },
      { key: 'app.timezone', label: 'Fuseau horaire', placeholder: 'Europe/Paris', description: 'Fuseau horaire par défaut pour les planifications' },
    ],
  },
];

export default async function AdminSettingsPage() {
  const settings = await getAppSettings();
  const settingsMap = Object.fromEntries(settings.map((s) => [s.key, s.value]));

  return (
    <div className="space-y-6 w-full max-w-3xl">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Paramètres avancés</h2>
        <p className="text-muted-foreground">
          Configuration sensible — réservé au super administrateur
        </p>
      </div>

      <form action={updateAppSettings} className="space-y-6">
        {settingsConfig.map((group) => (
          <Card key={group.section}>
            <CardHeader>
              <CardTitle>{group.section}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {group.fields.map((field) => (
                <div key={field.key} className="space-y-1">
                  <label className="text-sm font-medium">{field.label}</label>
                  <Input
                    name={field.key}
                    defaultValue={settingsMap[field.key] || ''}
                    placeholder={field.placeholder}
                  />
                  <p className="text-xs text-muted-foreground">{field.description}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}

        <Button type="submit" className="w-full">Enregistrer les paramètres</Button>
      </form>
    </div>
  );
}
