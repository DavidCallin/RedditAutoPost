# Reddit Post Assistant — Desktop

Application de bureau pour la gestion de campagnes de publication Reddit, construite avec Electron, React 18, Vite, Prisma et Puppeteer.

## Stack technique

| Technologie | Version | Usage |
|---|---|---|
| Electron | 33 | Application de bureau |
| React | 18 | Interface utilisateur |
| Vite | 6 | Bundler (renderer) |
| TypeScript | 5.7 | Typage statique |
| Prisma | 6 | ORM (SQLite) |
| Puppeteer Core | 26 | Automatisation navigateur |
| React Router | 7 | Navigation SPA |
| Tailwind CSS | 3.4 | Styles |
| Zod | 3 | Validation des données |
| Lucide React | - | Icônes |
| date-fns | 4 | Formatage des dates |

## Installation

```bash
# Cloner le projet
git clone <repo-url>
cd Desktop

# Installer les dépendances
npm install

# Initialiser la base de données
npx prisma migrate dev

# (Optionnel) Insérer des données de démo
node prisma/seed-demo.mjs

# Lancer en développement
npm run dev
```

## Variables d'environnement

| Variable | Description |
|---|---|
| `DATABASE_URL` | Chemin de la base SQLite |
| `ADVANCED_SETTINGS_PASSWORD` | Mot de passe pour les paramètres avancés |

> **Sécurité** :
> - Ne jamais stocker les mots de passe Reddit
> - `contextIsolation: true`, `nodeIntegration: false`
> - Ne jamais exposer `ADVANCED_SETTINGS_PASSWORD` au renderer ou au preload
> - Charger les secrets depuis `.env` uniquement côté processus principal
> - `.env` est exclu de Git

## Architecture

L'application suit l'architecture sécurisée Electron avec 3 processus isolés :

```
┌──────────────────────────────────────────────────────┐
│  Main Process (Node.js)                              │
│  ├── Services (DB, Auth, Scheduler, Browser)         │
│  ├── IPC Handlers                                    │
│  └── Automation (Puppeteer)                          │
├──────────────────────────────────────────────────────┤
│  Preload (contextBridge)                             │
│  └── Channels IPC autorisés uniquement               │
├──────────────────────────────────────────────────────┤
│  Renderer (React + Vite)                             │
│  └── Pages, composants UI                            │
└──────────────────────────────────────────────────────┘
```

## Fonctionnalités

### Publication rapide
Publier directement sur un subreddit : sélection du compte, nom de la communauté, type (texte/lien), titre et contenu.

### Campagnes
Campagnes de publication multi-subreddits :
- Création et édition complète
- Sélection et validation des subreddits cibles
- Suivi du statut (brouillon, programmée, en cours, terminée, échouée)
- Duplication de campagnes
- Rapports détaillés

### Programmation
Planification automatique des campagnes :
- Calendrier visuel (vue mois) et vue liste
- Sélection de la date et heure
- Annulation des programmations en attente
- Scheduler intégré au processus principal (vérification toutes les 60s)

### Gestion des comptes Reddit
- Ajout/suppression de comptes
- Connexion via navigateur Chrome avec profil persistant
- Vérification de session
- Gestion des navigateurs ouverts (fermeture individuelle ou globale)

### Tableau de bord
Vue d'ensemble avec statistiques : campagnes, publications réussies/échouées, comptes et activité récente.

### Historique
Journal d'exécution complet avec filtrage par niveau (info, erreur, warning).

### Paramètres
- Chemin Chrome configurable
- Mode headless
- Port de debug
- Paramètres avancés protégés par mot de passe

## Structure du projet

```
src/
├── main/                        # Processus principal Electron
│   ├── index.ts                 # Point d'entrée, fenêtre, tray
│   ├── ipc/
│   │   └── handlers.ts          # Handlers IPC (60+ canaux)
│   ├── services/
│   │   ├── account-service.ts   # Gestion navigateurs & publication
│   │   ├── advanced-auth.ts     # Authentification paramètres avancés
│   │   ├── database.ts          # Initialisation Prisma
│   │   └── scheduler.ts         # Scheduler automatique
│   └── windows/                 # Configuration fenêtres
├── preload/
│   └── index.ts                 # contextBridge, channels autorisés
├── renderer/                    # Interface React (Vite)
│   ├── pages/
│   │   ├── DashboardPage.tsx    # Tableau de bord
│   │   ├── PublishPage.tsx      # Publication rapide
│   │   ├── CampaignsPage.tsx    # Liste des campagnes
│   │   ├── CampaignEditPage.tsx # Édition campagne
│   │   ├── PostsPage.tsx        # Liste des publications
│   │   ├── PostEditPage.tsx     # Édition post
│   │   ├── SubredditsPage.tsx   # Gestion subreddits
│   │   ├── AccountsPage.tsx     # Gestion comptes Reddit
│   │   ├── CalendarPage.tsx     # Calendrier programmations
│   │   ├── QueuePage.tsx        # File d'attente
│   │   ├── HistoryPage.tsx      # Historique exécutions
│   │   ├── SettingsPage.tsx     # Paramètres
│   │   └── AdvancedSettingsPage.tsx
│   ├── components/
│   │   ├── ui/                  # Composants réutilisables
│   │   ├── BrowserManager.tsx   # Indicateur navigateurs actifs
│   │   ├── ThemeToggle.tsx      # Basculement clair/sombre
│   │   └── Toaster.tsx          # Notifications toast
│   ├── layouts/
│   │   └── AppLayout.tsx        # Sidebar + contenu
│   ├── hooks/                   # Hooks custom
│   ├── lib/
│   │   ├── api.ts               # Helper IPC
│   │   └── utils.ts             # Utilitaires
│   └── App.tsx                  # Routes React Router
├── shared/                      # Code partagé main/renderer
│   ├── constants/               # Canaux IPC, labels, valeurs par défaut
│   ├── types/                   # Types TypeScript
│   └── validation/              # Schémas Zod
└── automation/                  # Moteur Puppeteer
    ├── browser/                 # Gestion Chrome (lancement, profils)
    ├── forms/                   # Remplissage formulaires Reddit
    ├── publishing/              # Publication sur subreddits
    ├── rules/                   # Vérification règles subreddits
    ├── search/                  # Recherche de subreddits
    └── selector-engine/         # Moteur de sélecteurs CSS/pierce
```

## Communication IPC

Le renderer communique avec le processus principal via des canaux IPC explicitement autorisés dans le preload :

| Catégorie | Canaux | Description |
|---|---|---|
| Campagnes | `campaigns:*` | CRUD + duplication + statut |
| Posts | `posts:*` | CRUD + duplication |
| Comptes | `accounts:*` | CRUD + navigateur + session |
| Publications | `publications:*` | Liste, file, annulation |
| Programmations | `schedules:*` | CRUD + annulation |
| Rapports | `reports:*` | Liste, détail, export |
| Logs | `logs:*` | Par campagne / publication |
| Paramètres | `settings:*` | Lecture / écriture / reset |
| Dashboard | `dashboard:*` | Statistiques, activité récente |
| Publication directe | `publish:direct` | Publication rapide |
| Navigateurs | `browsers:*` | Liste, fermeture |

## Moteur de publication

Le moteur utilise Puppeteer avec des sélecteurs `pierce/` pour traverser le shadow DOM de Reddit :

- **`fillTextPost()` / `fillLinkPost()`** : remplissage des formulaires
- **`clickSubmit()`** : soumission avec détection du succès (redirection `/r/{sub}` ou `/comments/`)
- **Détection rate limit** : message "La limite de taux a été dépassée"
- **Profils persistants** : chaque compte Reddit a son propre profil Chrome

## Scripts

```bash
npm run dev              # Lancer en développement (Vite + Electron)
npm run build            # Build de production
npm run dev:renderer     # Vite seul (renderer)
npm run dev:main         # Compiler le main process
npx prisma studio        # Interface visuelle de la BDD
npx prisma migrate dev   # Appliquer les migrations
node prisma/seed-demo.mjs  # Données de démo
```

## Licence

Projet privé.
