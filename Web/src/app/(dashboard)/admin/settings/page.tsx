import { getAppSettings, updateAppSettings } from '@/lib/actions';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { DURATION_UNITS, splitDuration } from '@/lib/duration';

type SettingField = {
  key: string;
  label: string;
  placeholder: string;
  description: string;
  /** 'duration' : valeur + unité (ms, s, min, h), enregistrée en millisecondes */
  type?: 'duration';
  /** Valeur par défaut en ms pour un champ durée vide */
  defaultMs?: number;
};

const settingsConfig: Array<{ section: string; fields: SettingField[] }> = [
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
      { key: 'automation.delayMin', label: 'Délai minimum entre deux publications', placeholder: '10', type: 'duration', defaultMs: 2000, description: 'Après chaque publication d\'une campagne, le bot attend un délai aléatoire entre le minimum et le maximum. Recommandé pour un même compte : 10 à 30 minutes.' },
      { key: 'automation.delayMax', label: 'Délai maximum entre deux publications', placeholder: '30', type: 'duration', defaultMs: 5000, description: 'Doit être supérieur ou égal au minimum (corrigé automatiquement sinon). 24 h maximum.' },
      { key: 'automation.captchaTimeout', label: 'Attente d\'une intervention manuelle', placeholder: '10', type: 'duration', defaultMs: 600_000, description: 'Quand Reddit demande de confirmer « je ne suis pas un robot », ou que l\'image n\'a pas pu être jointe automatiquement, l\'outil attend ce délai que vous le fassiez dans Chrome (puis « Continuer »), sinon la publication passe en échec. Nécessite Chrome visible (Mode headless = false).' },
      { key: 'automation.manualPublishTimeout', label: 'Attente du clic « Publier » (mode manuel)', placeholder: '5', type: 'duration', defaultMs: 300_000, description: 'Campagnes en mode manuel : le bot remplit le formulaire puis attend ce délai que vous cliquiez « Publier » dans Chrome. Passé ce délai, le subreddit est abandonné et le bot passe au suivant.' },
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
      { key: 'media.libraryDir', label: 'Dossier des photos sur le serveur', placeholder: '~/photos', description: 'Dossier (et sous-dossiers) où vous déposez vos photos sur le serveur, pour les choisir avec « Depuis le serveur » dans Publier et dans les campagnes. ~ = dossier personnel de l\'utilisateur qui fait tourner l\'application.' },
      { key: 'app.vncUrl', label: 'Adresse de l\'écran distant (noVNC)', placeholder: 'http://localhost:6080/vnc.html', description: 'Facultatif. Sur un VPS : lien affiché quand une publication attend une action manuelle (CAPTCHA, image), pour ouvrir Chrome à distance.' },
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
              {group.fields.map((field) => {
                if (field.type === 'duration') {
                  const stored = parseInt(settingsMap[field.key] || '', 10);
                  const current = splitDuration(Number.isFinite(stored) ? stored : field.defaultMs ?? 0);
                  return (
                    <div key={field.key} className="space-y-1">
                      <label className="text-sm font-medium">{field.label}</label>
                      <div className="flex gap-2">
                        <Input
                          name={`${field.key}__value`}
                          type="number"
                          min={0}
                          step="any"
                          defaultValue={current.value}
                          placeholder={field.placeholder}
                          className="w-40"
                        />
                        <select
                          name={`${field.key}__unit`}
                          defaultValue={current.unit}
                          className="flex h-9 rounded-md border border-input bg-background text-foreground px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                        >
                          {DURATION_UNITS.map(u => (
                            <option key={u.value} value={u.value}>{u.label}</option>
                          ))}
                        </select>
                      </div>
                      <p className="text-xs text-muted-foreground">{field.description}</p>
                    </div>
                  );
                }
                return (
                  <div key={field.key} className="space-y-1">
                    <label className="text-sm font-medium">{field.label}</label>
                    <Input
                      name={field.key}
                      defaultValue={settingsMap[field.key] || ''}
                      placeholder={field.placeholder}
                    />
                    <p className="text-xs text-muted-foreground">{field.description}</p>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}

        <Button type="submit" className="w-full">Enregistrer les paramètres</Button>
      </form>
    </div>
  );
}
