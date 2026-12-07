# Reddit Post Assistant — Web

Application web de gestion de campagnes de publication Reddit, construite avec Next.js 15, React 19, Prisma et Puppeteer.

## Stack technique

| Technologie | Version | Usage |
|---|---|---|
| Next.js | 15 | Framework fullstack (App Router) |
| React | 19 | Interface utilisateur |
| TypeScript | 5.7 | Typage statique |
| Prisma | 6 | ORM (SQLite) |
| Puppeteer Core | 26 | Automatisation navigateur |
| Tailwind CSS | 3.4 | Styles |
| Zod | 3 | Validation des données |
| Lucide React | - | Icônes |

## Installation

```bash
# Cloner le projet
git clone <repo-url>
cd Web

# Installer les dépendances
npm install

# Configurer l'environnement
cp .env.example .env
# Éditer .env avec vos paramètres

# Initialiser la base de données
npx prisma migrate dev

# (Optionnel) Insérer des données de démo
node prisma/seed-demo.mjs

# Lancer le serveur de développement
npm run dev
```

L'application sera accessible sur `http://localhost:3000`.

## Variables d'environnement

| Variable | Description |
|---|---|
| `DATABASE_URL` | Chemin de la base SQLite (`file:./reddit-post-assistant.db`) |
| `NEXTAUTH_SECRET` | Clé secrète pour l'authentification |
| `NEXTAUTH_URL` | URL de l'application (`http://localhost:3000`) |
| `ADVANCED_SETTINGS_PASSWORD` | Mot de passe pour les paramètres avancés |

> **Sécurité** : ne jamais stocker les mots de passe Reddit. Ne pas contourner CAPTCHA, restrictions ou protections anti-bot. Le fichier `.env` est exclu de Git.

## Fonctionnalités

### Publication rapide
Publier directement sur un subreddit en sélectionnant un compte Reddit connecté, le nom de la communauté, le type (texte/lien), le titre et le contenu.

### Campagnes
Créer et gérer des campagnes de publication multi-subreddits :
- Sélection de subreddits cibles
- Validation avant publication
- Suivi du statut (brouillon, en cours, terminée, échouée)
- Rapports détaillés par campagne

### Programmation
Planifier l'exécution automatique de campagnes :
- Sélection de la date et heure
- Fuseau horaire automatique
- Annulation possible tant que non exécutée
- Scheduler intégré (vérification toutes les 60 secondes)

### Calendrier
Vue calendrier mensuelle et liste des programmations avec statut en temps réel.

### File d'attente
Suivi des publications en cours et en attente d'exécution.

### Gestion des comptes Reddit
- Ajout/suppression de comptes
- Connexion via navigateur Chrome (profil persistant)
- Vérification de session

### Administration
- Gestion des utilisateurs (rôles : user, admin, superadmin)
- Paramètres globaux (chemin Chrome, mode headless, délais)

## Structure du projet

```
src/
├── app/
│   ├── (auth)/              # Pages login / register
│   ├── (dashboard)/         # Pages principales
│   │   ├── accounts/        # Gestion comptes Reddit
│   │   ├── admin/           # Administration utilisateurs
│   │   ├── calendar/        # Calendrier des programmations
│   │   ├── campaigns/       # Gestion des campagnes
│   │   ├── history/         # Historique des exécutions
│   │   ├── posts/           # Gestion des publications
│   │   ├── publish/         # Publication rapide
│   │   ├── queue/           # File d'attente
│   │   ├── settings/        # Paramètres
│   │   └── subreddits/      # Gestion des subreddits
│   ├── api/                 # Routes API
│   │   ├── accounts/        # CRUD comptes
│   │   ├── admin/           # API administration
│   │   ├── auth/            # Authentification
│   │   ├── browsers/        # Gestion navigateurs
│   │   ├── campaigns/       # CRUD campagnes
│   │   ├── publish/         # Publication directe
│   │   └── schedules/       # CRUD programmations
│   └── globals.css
├── components/
│   ├── ui/                  # Composants réutilisables (Button, Card, Input, Select...)
│   └── Sidebar.tsx          # Navigation principale
├── lib/
│   ├── actions.ts           # Server Actions
│   ├── auth.ts              # Configuration authentification
│   ├── automation/
│   │   ├── campaign-runner.ts   # Moteur de publication (Puppeteer)
│   │   └── scheduler.ts        # Scheduler automatique
│   ├── db.ts                # Instance Prisma
│   └── utils.ts             # Utilitaires
└── instrumentation.ts       # Démarrage du scheduler au boot
```

## API Routes

| Méthode | Route | Description |
|---|---|---|
| GET | `/api/accounts` | Liste des comptes Reddit |
| POST | `/api/publish` | Publication rapide |
| GET | `/api/campaigns` | Liste des campagnes |
| DELETE | `/api/campaigns` | Supprimer une campagne |
| GET | `/api/schedules` | Liste des programmations |
| POST | `/api/schedules` | Créer une programmation |
| DELETE | `/api/schedules/[id]` | Annuler une programmation |

## Moteur de publication

Le moteur utilise Puppeteer avec des sélecteurs `pierce/` pour traverser le shadow DOM de Reddit :

- **`premierVisible()`** : polling `boundingBox()` pour trouver des éléments visibles
- **`saisir()`** : scroll, focus, puis saisie avec délai humain
- **Détection de succès** : redirection vers `/r/{sub}` ou `/comments/`
- **Détection rate limit** : message "La limite de taux a été dépassée"

## Scripts

```bash
npm run dev          # Serveur de développement
npm run build        # Build de production
npm run start        # Serveur de production
npx prisma studio    # Interface visuelle de la BDD
npx prisma migrate dev   # Appliquer les migrations
node prisma/seed-demo.mjs  # Données de démo
```

## Licence

Projet privé.
