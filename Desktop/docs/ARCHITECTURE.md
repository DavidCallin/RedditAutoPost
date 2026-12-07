# Architecture

## Vue d'ensemble

```
┌─────────────────────────────────────────┐
│              Renderer (React)            │
│  Vite + React 18 + Tailwind + shadcn/ui │
│           HashRouter (SPA)               │
└───────────────┬─────────────────────────┘
                │ IPC (contextBridge)
┌───────────────▼─────────────────────────┐
│          Preload (whitelist)             │
│    contextIsolation: true                │
│    Channel validation avant invoke       │
└───────────────┬─────────────────────────┘
                │ ipcMain.handle()
┌───────────────▼─────────────────────────┐
│         Main Process (Electron)          │
│  ┌─────────┐ ┌──────────┐ ┌──────────┐  │
│  │ IPC     │ │ Database │ │ Advanced │  │
│  │Handlers │ │ Service  │ │ Auth     │  │
│  └────┬────┘ └────┬─────┘ └──────────┘  │
│       │           │                      │
│  ┌────▼───────────▼────────────────────┐ │
│  │        Automation Layer             │ │
│  │  Browser │ Search │ Forms │ Publish │ │
│  │          Selector Engine            │ │
│  └─────────────────────────────────────┘ │
└──────────────────────────────────────────┘
                │ Unix socket / Named pipe
┌───────────────▼─────────────────────────┐
│        Background Worker                 │
│  Standalone Node.js process              │
│  Process lock + Scheduler                │
└──────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────┐
│          SQLite (Prisma)                 │
│  WAL mode + busy_timeout                 │
│  11 modèles (voir schema.prisma)        │
└──────────────────────────────────────────┘
```

## Couches

### Renderer
- React 18 avec HashRouter (compatible file:// d'Electron)
- Tailwind CSS + shadcn/ui (composants Radix UI)
- Communication avec le main process via `window.electronAPI`
- Aucun accès Node.js direct (nodeIntegration: false)

### Preload
- Expose `electronAPI` via `contextBridge`
- Whitelist de canaux IPC autorisés
- Validation avant chaque `ipcRenderer.invoke()`

### Main Process
- **IPC Handlers** : 40+ gestionnaires couvrant tout le CRUD, tous validés avec Zod
- **Database Service** : Singleton PrismaClient, WAL mode, foreign keys
- **Advanced Auth** : Vérification timing-safe, rate limiting (5 tentatives max, backoff exponentiel)
- **Account Service** : Gestion des profils Chrome par compte, ports de debug uniques

### Automation Layer
- **Selector Engine** : 5 ElementDefinitions avec stratégies ordonnées par priorité (pierce/, aria, text, placeholder, CSS)
- **Browser Manager** : Connexion/déconnexion Puppeteer, lancement Chrome détaché
- **Subreddit Search** : Extraction depuis connexion-manuelle.js, API JSON Reddit
- **Title Checker** : Vérification des règles de titre (longueur, required strings, blacklist, regex)
- **Form Filler** : Remplissage via Selector Engine
- **Publisher** : Orchestration publication avec captures d'erreur

### Background Worker
- Processus Node.js standalone (survit à la fermeture de la fenêtre Electron)
- Fichier de verrouillage PID pour empêcher les instances concurrentes
- IPC via Unix socket (Linux/Mac) ou Named pipe (Windows)
- Polling scheduler toutes les 30 secondes

### Base de données
- SQLite via Prisma ORM
- WAL mode pour performances en lecture concurrente
- busy_timeout pour éviter les SQLITE_BUSY
- 11 modèles : RedditAccount, Campaign, Post, Subreddit, CampaignSubreddit, Publication, Schedule, Report, ExecutionLog, Setting

## Flux de données

### Publication manuelle
1. Utilisateur crée Campaign + Post dans le renderer
2. IPC → Main process valide avec Zod, persiste en base
3. Utilisateur lance la publication
4. Main process ouvre Chrome via BrowserManager
5. Selector Engine détecte les champs du formulaire Reddit
6. FormFiller remplit titre/contenu/URL
7. Publisher clique sur Publier et vérifie le résultat
8. Publication mise à jour en base, event push vers renderer

### Publication planifiée
1. Schedule créé avec date/heure via Calendar
2. Worker poll la base toutes les 30 secondes
3. Quand un schedule arrive à échéance, le worker exécute la publication
4. Résultat persisté en base (Publication + ExecutionLog)
5. Main process notifié via socket IPC, push vers renderer

## Sécurité

- **IPC** : Whitelist de canaux, validation Zod sur chaque entrée
- **Authentification avancée** : Mot de passe .env, timing-safe compare, rate limiting, jamais exposé au renderer
- **Chrome** : Profils isolés par compte, ports de debug uniques
- **CSP** : Meta tag dans index.html
- **Pas de stockage de credentials** : Connexion Reddit manuelle via Chrome
