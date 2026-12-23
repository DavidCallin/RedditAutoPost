# Reddit Post Assistant — Desktop

L'application de bureau **embarque la version Web** (`../Web`). Elle lance son serveur en local et l'affiche dans
une fenêtre. Toutes les fonctions de la version Web sont donc disponibles, avec les mêmes écrans : campagnes,
tracking, À commenter, garde-fous, santé des comptes, photos… Chaque évolution de la version Web arrive dans le
Desktop dès qu'on le reconstruit.

## Ce que fait l'app

- Elle lance le serveur Web avec le Node intégré à Electron : rien d'autre à installer qu'un Chrome ou Chromium.
- Elle garde ses données dans le dossier utilisateur, et non dans le dossier de l'app :
  - Linux : `~/.config/reddit-post-assistant/`
  - Windows : `%APPDATA%\reddit-post-assistant\`
  - Contenu :
    - `reddit-assistant.db` : la base SQLite ;
    - `uploads/` : les images envoyées ;
    - `public/screenshots/` : les captures d'erreur ;
    - `logs/serveur.log` : le journal du serveur ;
    - `desktop.json` : les secrets locaux, à ne pas partager.
- Elle met la base à jour (`prisma db push`) quand le schéma de la version Web a changé.
- Elle connecte automatiquement un utilisateur local (superadmin) : pas d'écran de connexion.
- Les profils Chrome des comptes Reddit sont ceux de la version Web en local
  (`~/.config/reddit-assistant/profiles`) : un compte déjà connecté le reste.
- Fermer la fenêtre garde l'app dans la barre des tâches, et les campagnes en cours continuent. « Quitter » (menu
  ou icône) arrête tout.
- Les liens externes (Reddit, Telegram…) s'ouvrent dans le navigateur habituel.

## Construire et lancer

Prérequis : Node.js 22 et les dépendances des deux dossiers.

```bash
cd ../Web && npm ci          # dépendances de la version Web
cd ../Desktop && npm ci      # Electron

npm run build:web            # compile la version Web en mode autonome dans web-dist/
npm start                    # compile la partie Electron et lance l'app
```

Après chaque mise à jour de la version Web (`git pull`), relancez `npm run build:web`.

Pour faire un essai sans toucher à vos données : `RPA_DONNEES=/tmp/essai npm start`.

## Empaqueter

```bash
npm run package:linux        # AppImage et .deb dans out/
```

Le paquet contient le serveur Web compilé, le client Prisma et l'outil `prisma` (mise à jour de la base). Leurs
moteurs dépendent du système : construisez le paquet Windows sous Windows et le paquet macOS sous macOS.

La construction refuse de continuer si un fichier `.env` ou une base `.db` se retrouve dans le paquet.

## Organisation

| Chemin | Rôle |
| --- | --- |
| `src/main/index.ts` | Fenêtre, menus, icône de la barre des tâches, connexion automatique |
| `src/main/serveur.ts` | Démarrage du serveur Web, base de données, utilisateur local |
| `scripts/build-web.mjs` | Compile `../Web` en mode autonome et prépare `web-dist/` |
| `scripts/desktop-init.cjs` | Crée ou remet en état l'utilisateur local |
| `scripts/desktop-serveur.mjs` | Lance le serveur et l'arrête si l'app se ferme |
| `connexion-manuelle.js` | Ancien outil en ligne de commande (`npm run legacy`), indépendant de l'app |

## Ancienne version

Jusqu'à la version 1, le Desktop avait sa propre interface React et sa propre base, sans les fonctions ajoutées
ensuite à la version Web. Elle reste dans l'historique git (commit `df0ef14`). Son ancienne base
(`reddit-post-assistant.db`) n'est ni reprise ni modifiée.
