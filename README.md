# Reddit Post Assistant

Outil de gestion et d'automatisation de campagnes de publication Reddit, disponible en deux versions : une application de bureau (Electron) et une application web (Next.js).

## Plateformes

| Plateforme | Stack | Description |
|---|---|---|
| [**Desktop**](Desktop/) | Electron (embarque la version Web) | Application de bureau : la version Web lancée en local, base SQLite locale, connexion automatique |
| [**Web**](Web/) | Next.js 15 + React 19 + Prisma + Puppeteer | Application web multi-utilisateurs avec authentification et rôles |

Chaque plateforme dispose de son propre README avec les instructions d'installation, la structure du projet et la documentation complète :

- [Desktop/README.md](Desktop/README.md)
- [Web/README.md](Web/README.md)

## Fonctionnalités communes

- **Publication rapide** — Publier sur un subreddit en quelques clics
- **Campagnes** — Campagnes de publication multi-subreddits avec suivi de statut
- **Programmation** — Planification automatique avec calendrier visuel et scheduler intégré
- **Gestion des comptes** — Multi-comptes Reddit avec profils Chrome persistants
- **File d'attente** — Suivi en temps réel des publications
- **Historique** — Journal d'exécution avec filtrage par niveau
- **Thème clair/sombre** — Interface adaptative

## Prérequis

- Node.js ≥ 18
- npm ≥ 9
- Chrome ou Chromium installé

## Démarrage rapide

```bash
# Cloner le dépôt
git clone https://github.com/DavidCallin/RedditAutoPost.git
cd "Reddit Post assistant"

# Choisir une plateforme
cd Web    # ou cd Desktop

# Installer et lancer
npm install
npx prisma migrate dev
npm run dev
```

## Moteur de publication

Les deux plateformes partagent le même moteur d'automatisation basé sur Puppeteer :

- Sélecteurs `pierce/` pour traverser le shadow DOM de Reddit
- Détection résiliente des éléments via polling `boundingBox()`
- Saisie avec délai humain pour éviter la détection
- Détection du succès par redirection (`/r/{sub}` ou `/comments/`)
- Détection du rate limit Reddit

## Sécurité

- Ne jamais stocker les mots de passe Reddit (connexion manuelle via Chrome)
- Ne pas contourner CAPTCHA, restrictions, protections anti-bot ou règles Reddit
- `contextIsolation: true`, `nodeIntegration: false` (Desktop)
- Secrets chargés depuis `.env` uniquement côté serveur/processus principal
- `.env` exclu de Git et des artefacts publics
- Validation des entrées avec Zod

## Licence

Projet privé.
