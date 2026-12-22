import { getAppSettings, updateAppSettings } from '@/lib/actions';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { DURATION_UNITS, splitDuration, formatDuration } from '@/lib/duration';
import { DEFAUTS_GARDE_FOUS as D } from '@/lib/garde-fous';

type SettingField = {
  key: string;
  label: string;
  placeholder: string;
  description: string;
  /** 'duration' : valeur + unité (ms, s, min, h), enregistrée en millisecondes */
  type?: 'duration';
  /** Valeur par défaut en ms pour un champ durée vide */
  defaultMs?: number;
  /** Valeur affichée tant que le paramètre n'a jamais été enregistré (champ texte) */
  defaut?: string;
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
      { key: 'automation.delayMin', label: 'Délai minimum entre deux publications', placeholder: '15', type: 'duration', defaultMs: D.delaiMinMs, description: 'Après chaque publication d\'une campagne, le bot attend un délai aléatoire entre le minimum et le maximum. Recommandé pour un même compte : 15 à 30 minutes.' },
      { key: 'automation.delayMax', label: 'Délai maximum entre deux publications', placeholder: '30', type: 'duration', defaultMs: D.delaiMaxMs, description: 'Doit être supérieur ou égal au minimum (corrigé automatiquement sinon). 24 h maximum.' },
      { key: 'automation.delayFloor', label: 'Plancher anti-spam des délais', placeholder: '5', type: 'duration', defaultMs: D.delaiPlancherMs, description: 'Les délais ci-dessus ne descendent jamais sous cette valeur : des posts trop rapprochés déclenchent le filtre anti-spam de Reddit.' },
      { key: 'automation.captchaTimeout', label: 'Attente d\'une intervention manuelle', placeholder: '10', type: 'duration', defaultMs: 600_000, description: 'Quand Reddit demande de confirmer « je ne suis pas un robot », ou que l\'image n\'a pas pu être jointe automatiquement, l\'outil attend ce délai que vous le fassiez dans Chrome (puis « Continuer »), sinon la publication passe en échec. Nécessite Chrome visible (Mode headless = false).' },
      { key: 'automation.manualPublishTimeout', label: 'Attente du clic « Publier » (mode manuel)', placeholder: '5', type: 'duration', defaultMs: 300_000, description: 'Campagnes en mode manuel : le bot remplit le formulaire puis attend ce délai que vous cliquiez « Publier » dans Chrome. Passé ce délai, le subreddit est abandonné et le bot passe au suivant.' },
    ],
  },
  {
    section: 'Sécurité',
    fields: [
      { key: 'security.maxAccountsPerUser', label: 'Max comptes par utilisateur', placeholder: 'illimité', description: 'Nombre maximum de comptes Reddit par utilisateur (vide = pas de limite)' },
    ],
  },
  {
    section: 'Sécurité du compte Reddit (anti-spam)',
    fields: [
      { key: 'security.youngAccountDays', label: 'Compte jeune : âge en dessous duquel', placeholder: String(D.ageJeuneJours), description: `Jours depuis la création du compte Reddit. Un compte jeune (ou avec peu de karma) a un quota réduit et publie son CTA sans lien. Défaut : ${D.ageJeuneJours} jours.` },
      { key: 'security.youngAccountKarma', label: 'Compte jeune : karma en dessous duquel', placeholder: String(D.karmaJeune), description: `Karma total (posts + commentaires). Défaut : ${D.karmaJeune}.` },
      { key: 'security.maxPostsPerDay', label: 'Posts maximum par compte sur 24 h', placeholder: String(D.postsParJour), description: `Au-delà, la campagne s'arrête et indique quand relancer ; la page Publier refuse. Défaut : ${D.postsParJour}.` },
      { key: 'security.maxPostsPerDayYoung', label: 'Posts maximum sur 24 h (compte jeune)', placeholder: String(D.postsParJourJeune), description: `Défaut : ${D.postsParJourJeune}.` },
      { key: 'security.subredditCooldown', label: 'Délai avant de republier dans le même subreddit', placeholder: '24', type: 'duration', defaultMs: D.cooldownSubredditMs, description: 'Même compte, même subreddit : le subreddit est sauté tant que ce délai n\'est pas écoulé. Beaucoup de subreddits limitent à 1 post par jour.' },
      { key: 'security.duplicateWindow', label: 'Fenêtre de détection des doublons', placeholder: '7', type: 'duration', defaultMs: D.fenetreDoublonsMs, description: 'Avertit si un titre ou une photo a déjà été publié par le compte pendant cette période.' },
      { key: 'security.removalsBeforePause', label: 'Retraits « par Reddit » avant mise en pause', placeholder: String(D.retraitsAvantPause), description: `Nombre de posts retirés par les filtres de Reddit en 24 h qui met le compte en pause (campagnes arrêtées, reprise manuelle dans Comptes Reddit). Défaut : ${D.retraitsAvantPause}.` },
      { key: 'security.subredditBlacklist', label: 'Liste noire de subreddits (mots-clés)', placeholder: 'wifetrade, exposed…', defaut: D.listeNoire, description: 'Mots-clés séparés par des virgules. Tout subreddit dont le nom en contient un (sans tenir compte de _ et -) est écarté du tracking auto et des campagnes, et signalé dans Publier.' },
    ],
  },
  {
    section: 'Application',
    fields: [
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
                  const plancher = parseInt(settingsMap['automation.delayFloor'] || '', 10);
                  const plancherMs = Number.isFinite(plancher) ? plancher : D.delaiPlancherMs;
                  const sousPlancher = (field.key === 'automation.delayMin' || field.key === 'automation.delayMax')
                    && (Number.isFinite(stored) ? stored : field.defaultMs ?? 0) < plancherMs;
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
                      {sousPlancher && (
                        <p className="text-xs text-amber-600 dark:text-amber-400">
                          ⚠ Inférieur au plancher anti-spam : le bot utilisera {formatDuration(plancherMs)}.
                        </p>
                      )}
                    </div>
                  );
                }
                return (
                  <div key={field.key} className="space-y-1">
                    <label className="text-sm font-medium">{field.label}</label>
                    <Input
                      name={field.key}
                      defaultValue={settingsMap[field.key] ?? field.defaut ?? ''}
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
