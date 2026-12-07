# Reddit Post Assistant

Application de bureau pour gérer des campagnes de publication Reddit, construite avec Electron, React, TypeScript et Puppeteer.

## Fonctionnalités

- **Dashboard** — Vue d'ensemble des campagnes, publications et activité
- **Campagnes** — Création et gestion de campagnes de publication multi-subreddits
- **Posts** — Éditeur de posts avec brouillons et modèles
- **Subreddits** — Recherche et gestion de subreddits cibles
- **Comptes** — Support multi-comptes Reddit avec profils Chrome isolés
- **Calendrier** — Planification visuelle des publications
- **File d'attente** — Suivi en temps réel des publications en cours
- **Historique** — Rapports et logs d'exécution
- **Paramètres** — Configuration de la recherche, publication et worker
- **Selector Engine** — Détection résiliente des éléments DOM Reddit
- **Background Worker** — Processus indépendant pour les publications planifiées

## Prérequis

- Node.js ≥ 18
- Chrome ou Chromium installé
- npm ≥ 9

## Installation

```bash
npm install
npx prisma generate
npx prisma migrate dev
```

## Développement

```bash
npm run dev
```

Lance simultanément la compilation TypeScript du processus main (watch) et le serveur Vite du renderer.

## Build

```bash
npm run build
```

Compile le renderer (Vite), le processus main (tsc) et le worker (tsc).

## Packaging

```bash
# Linux (AppImage + deb)
npm run package:linux

# Windows (NSIS installer)
npm run package:win

# macOS (DMG)
npm run package:mac
```

## Tests

```bash
npm test            # Exécution unique
npm run test:watch  # Mode watch
```

## Structure du projet

```
src/
├── main/           # Processus Electron principal
│   ├── index.ts    # Lifecycle, BrowserWindow, System Tray
│   ├── ipc/        # Gestionnaires IPC (handlers.ts)
│   └── services/   # Database, auth, accounts
├── preload/        # Bridge contextIsolation
├── renderer/       # Interface React
│   ├── pages/      # Pages de l'application
│   ├── components/ # Composants UI (shadcn/ui)
│   ├── hooks/      # Hooks React (useIpc, useSecretSequence)
│   ├── layouts/    # AppLayout avec sidebar
│   └── lib/        # Utilitaires (api, cn)
├── shared/         # Code partagé main/renderer
│   ├── types/      # Interfaces TypeScript
│   ├── constants/  # Channels IPC, settings par défaut
│   └── validation/ # Schémas Zod
├── automation/     # Moteur d'automatisation
│   ├── selector-engine/  # Détection résiliente DOM
│   ├── browser/    # Gestion Chrome/Puppeteer
│   ├── search/     # Recherche de subreddits
│   ├── rules/      # Vérification des règles de titre
│   ├── forms/      # Remplissage de formulaires
│   └── publishing/ # Orchestration de publication
└── worker/         # Background Worker indépendant
prisma/
├── schema.prisma   # Schéma de données (11 modèles)
└── migrations/     # Migrations SQLite
```

## Sécurité

- `contextIsolation: true`, `nodeIntegration: false`
- Canal IPC whitelist dans le preload
- Validation Zod sur toutes les entrées IPC
- Mots de passe Reddit jamais stockés (connexion manuelle via Chrome)
- `ADVANCED_SETTINGS_PASSWORD` vérifié uniquement côté main process
- Comparaison timing-safe + rate limiting pour l'authentification avancée

## Accès aux paramètres avancés

Séquence secrète : `Ctrl+Tab` → `M` → `D` → `P` (dans les 5 secondes)

Mot de passe configuré via `.env` :
```
ADVANCED_SETTINGS_PASSWORD=votre_mot_de_passe
```

## Script CLI Legacy

Le script en ligne de commande original reste disponible :
```bash
npm run legacy
```

---

### Fonctionnement du script legacy

1. Lit `options/option.txt` (mots-clés, titre, contenu).
2. Lance Chrome avec un profil dédié (ou se branche dessus s'il tourne déjà).
3. Attend que tu te connectes à Reddit à la main (la session est conservée dans le profil).
4. Cherche les subreddits correspondant aux mots-clés et enregistre le résultat dans `subreddits.json`.
5. Pour chaque subreddit, vérifie que le titre respecte les règles de la communauté.
6. Détecte s'il n'accepte que les publications de type lien.
7. Ouvre les N plus gros subreddits conformes dans des onglets.
8. Clique sur Publier automatiquement (sauf avec `--pubauto=off`), avec une pause de 60 s entre deux publications.
9. Écrit un rapport dans `rapports/`.

```bash
node connexion-manuelle.js                           # ouvre 3 subreddits
node connexion-manuelle.js --nb=5                    # ouvre 5 subreddits
node connexion-manuelle.js --lien=monlien.com        # lien pour les subreddits qui l'exigent
node connexion-manuelle.js --subname=webdev           # un seul subreddit, sans recherche
node connexion-manuelle.js --pubauto=off              # désactive la publication automatique
node connexion-manuelle.js --file=autre/fichier.txt   # utilise un autre fichier d'options
```
