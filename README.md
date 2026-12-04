# Reddit Post Assistant

Script en ligne de commande qui cherche des subreddits à partir de mots-clés (ou cible un subreddit précis avec `--subname`), vérifie les règles de chaque communauté, remplit le formulaire de publication avec ton titre et ton contenu, puis **publie automatiquement**.

Avec `--pubauto=off`, la publication automatique est désactivée : le script ouvre les formulaires pré-remplis et tu publies toi-même dans chaque onglet.

## Fonctionnement

1. Lit `options/option.txt` (mots-clés, titre, contenu).
2. Lance Chrome avec un profil dédié (ou se branche dessus s'il tourne déjà).
3. Attend que tu te connectes à Reddit à la main (la session est conservée dans le profil).
4. Cherche les subreddits correspondant aux mots-clés et enregistre le résultat dans `subreddits.json`.
5. Pour chaque subreddit, vérifie que le **titre respecte les règles** de la communauté (sinon le subreddit est ignoré).
6. Détecte s'il n'accepte que les publications de type **lien**.
7. Ouvre les N plus gros subreddits conformes dans des onglets : formulaire **texte** (titre + contenu) ou formulaire **lien** (titre + lien) selon le cas.
8. Clique sur **Publier** automatiquement (sauf avec `--pubauto=off`), avec une pause de 60 s entre deux publications.
9. Écrit un **rapport** dans `rapports/` : subreddits publiés, prêts, ignorés, erreurs, et la raison de chacun.
10. Demande : **`q`** pour quitter ou **`r`** pour reprendre depuis le début. Chrome reste ouvert : tu relis, choisis un flair si besoin et cliques sur **Publier**.


## Prérequis

- **Node.js 18 ou plus récent** (`node -v` pour vérifier)
- **Google Chrome ou Chromium** installé sur la machine
- Un compte Reddit

## Installation

```bash
# 1. Aller dans le dossier du projet
cd ton-projet

# 2. Initialiser le projet (si package.json n'existe pas encore)
npm init -y
npm pkg set type=module

# 3. Installer la dépendance
npm install puppeteer-core
```

### Dépendances

| Paquet | Rôle |
|---|---|
| `puppeteer-core` (v21 ou plus) | Pilote Chrome. Les sélecteurs `pierce/...` utilisés pour le Shadow DOM de Reddit nécessitent une version récente. |

Les modules `node:child_process`, `node:os`, `node:path`, `node:fs` et `node:readline` sont fournis par Node.js.

Le projet nécessite `"type": "module"` dans `package.json`, car le script utilise la syntaxe `import`.

### Structure du projet

```
ton-projet/
├── connexion-manuelle.js
├── package.json
├── options/
│   └── option.txt
├── subreddits.json        (généré)
├── rapports/              (généré : un rapport par exécution)
└── captures/              (généré en cas d'erreur)
```

## Configuration

### 1. Chemin de Chrome

Dans `connexion-manuelle.js`, section « À adapter » :

```js
const CHROME = '/usr/bin/google-chrome';
```

Pour trouver le bon chemin :

```bash
which google-chrome
# ou
which chromium
```

### 2. Autres constantes (optionnelles)

| Constante | Défaut | Description |
|---|---|---|
| `PROFIL` | `~/chrome-puppeteer` | Profil Chrome dédié, où les cookies de connexion sont conservés |
| `PORT` | `9222` | Port de débogage de Chrome |
| `FICHIER_OPTIONS` | `options/option.txt` | Fichier d'options par défaut |
| `NB_ONGLETS_DEFAUT` | `3` | Nombre de subreddits ouverts |
| `DELAI_PUBLICATIONS_MS` | `60000` | Pause entre deux publications automatiques (en millisecondes) |
| `FACTEUR_CANDIDATS` | `3` | Le script examine au plus `nb × 3` subreddits (certains peuvent être ignorés faute de lien) |
| `PAGES_MAX` | `2` | Pages de 100 résultats par mot-clé |
| `MIN_ABONNES` | `1000` | Nombre minimum d'abonnés pour retenir un subreddit |
| `DELAI_MS` | `7000` | Délai entre deux requêtes Reddit (évite les erreurs 429) |
| `FICHIER_SORTIE` | `subreddits.json` | Fichier de sortie de la recherche |
| `DOSSIER_CAPTURES` | `captures` | Dossier des captures d'écran d'erreur |
| `DOSSIER_RAPPORTS` | `rapports` | Dossier des rapports d'exécution |

### 3. Fichier `options/option.txt`

```
dev web, marketing
Mon titre de post
Voici la première ligne du contenu.

Et ici un deuxième paragraphe.
```

| Ligne | Contenu |
|---|---|
| 1 | Mots-clés des subreddits à chercher, séparés par des virgules (ignorée avec `--subname`) |
| 2 | Titre du post (300 caractères maximum) |
| 3 et suivantes | Contenu du post, retours à la ligne conservés |

Le script s'arrête avec un message clair si une ligne est vide ou si le fichier est introuvable.

## Utilisation

```bash
node connexion-manuelle.js                           # ouvre 3 subreddits
node connexion-manuelle.js --nb=5                    # ouvre 5 subreddits
node connexion-manuelle.js --lien=monlien.com        # lien pour les subreddits qui l'exigent
node connexion-manuelle.js --subname=webdev          # un seul subreddit, sans recherche
node connexion-manuelle.js --pubauto=off             # désactive la publication automatique
node connexion-manuelle.js --file=autre/fichier.txt  # utilise un autre fichier d'options
```

| Option | Description |
|---|---|
| `--nb=N` | Nombre de subreddits à ouvrir |
| `--lien=url` | Lien à utiliser dans les subreddits qui n'acceptent que les publications de type lien (`monlien.com` ou `https://monlien.com/page`) |
| `--subname=Nom` | Cible ce seul subreddit (`webdev` ou `r/webdev`). La ligne 1 du fichier d'options est ignorée et aucune recherche n'est faite. |
| `--pubauto=on\|off` | Active (défaut) ou désactive la publication automatique, y compris avec `--subname`. Avec `off`, les formulaires sont seulement pré-remplis. |
| `--file=chemin` | Chemin du fichier d'options |

### Publication automatique

Par défaut, pour chaque subreddit retenu (recherche par mots-clés ou `--subname`), le script remplit le formulaire, clique sur **Publier** et attend la page du post. L'URL du post publié est affichée dans le terminal et inscrite dans le rapport.

- **Pause entre deux publications** : 60 s (constante `DELAI_PUBLICATIONS_MS`), pour limiter les blocages de Reddit sur les comptes qui publient trop vite.
- **Flair obligatoire** : la publication n'est pas tentée. Le formulaire reste ouvert, tu choisis le flair et tu publies toi-même (le rapport le signale).
- **Publication échouée** (bouton désactivé, message d'erreur ou limite de Reddit, vérification…) : le formulaire reste ouvert pour que tu publies à la main. Une capture `captures/publication_<subreddit>_*.png` est enregistrée et le rapport donne la raison.
- **`--pubauto=off`** : désactive tout ça, y compris avec `--subname`. Le script ne clique jamais sur « Publier » et se contente de pré-remplir les formulaires.

```bash
node connexion-manuelle.js --pubauto=off                    # recherche + formulaires pré-remplis seulement
node connexion-manuelle.js --subname=webdev --pubauto=off   # un subreddit, sans publier
```

### Un seul subreddit : `--subname`

```bash
node connexion-manuelle.js --subname=webdev
```

- La ligne 1 du fichier d'options (mots-clés) est ignorée et aucune recherche n'est lancée.
- Le titre (ligne 2) et le contenu (ligne 3 et suivantes) sont utilisés comme d'habitude.
- Les mêmes vérifications s'appliquent avant publication : règles de titre, et lien exigé (avec `--lien=` ou question dans le terminal).
- La publication suit les mêmes règles que pour la recherche (voir « Publication automatique »).
- Si le subreddit est introuvable, privé ou banni, le script s'arrête et l'indique dans le rapport.
- `--nb` est sans effet dans ce mode.

### Règles de titre

Avant d'ouvrir un subreddit, le script lit ses exigences de publication auprès de Reddit et vérifie le titre :

| Règle vérifiée | Exemple de raison dans le rapport |
|---|---|
| Longueur minimale | `titre trop court (12 caractères, minimum 20)` |
| Longueur maximale | `titre trop long (150 caractères, maximum 120)` |
| Texte obligatoire | `le titre doit contenir : [Showoff] / [Help]` |
| Termes interdits | `le titre contient des termes interdits : gratuit` |
| Format imposé (regex) | `le titre ne respecte pas le format imposé (…)` |

Si le titre ne respecte pas une règle, le subreddit est **ignoré** et le script passe au suivant. Pour les textes obligatoires et les formats imposés, le titre doit en satisfaire au moins un.

Limites :

- Seules les règles techniques exposées par Reddit sont vérifiées. Les règles écrites dans la barre latérale ou gérées par AutoModerator ne sont pas détectables : lis toujours les règles avant de publier.
- Si Reddit ne renvoie pas les exigences d'un subreddit, il n'est pas ignoré : le rapport l'indique avec la mention « règles de titre non vérifiées ».
- Un flair obligatoire n'empêche pas l'ouverture du formulaire : il est signalé dans le rapport, et tu le choisis toi-même.

### Rapport

À chaque exécution, un fichier `rapports/rapport_AAAA-MM-JJ-HH-MM-SS.txt` est écrit, même en cas d'erreur. Il contient :

- les paramètres de l'exécution (mode, titre, lien) ;
- un résumé chiffré ;
- les subreddits **publiés automatiquement**, avec l'URL du post ;
- les subreddits **prêts à publier**, avec leurs notes (flair obligatoire, lien utilisé…) ;
- les subreddits **non publiés** et la raison : titre non conforme, lien exigé non fourni (N ou NA), erreur à l'ouverture, publication automatique échouée, subreddit inaccessible.

Avec `--pubauto=off`, rien n'est publié par le script : les subreddits dont le formulaire est ouvert apparaissent dans « prêts à publier ».

### Subreddits qui exigent un lien

Certains subreddits n'acceptent que les publications de type « lien ». Le script le détecte via le paramètre `submission_type` renvoyé par Reddit pour chaque subreddit.

- **Avec `--lien=`** : le formulaire « Lien » s'ouvre avec le titre et le lien pré-remplis. Le contenu du fichier d'options n'est pas utilisé, car une publication lien n'a pas de corps de texte.
- **Sans `--lien=`** : le script pose la question dans le terminal :

```
Le subreddit r/exemple exige un lien, aucun n'a été fourni.
Entre un lien, tape N pour ignorer et passer au suivant, ou NA pour ignorer tous les autres subreddits nécessitant un lien :
>
```

| Réponse | Effet |
|---|---|
| Un lien (`monlien.com`) | Utilisé pour ce subreddit, et réutilisé pour les suivants qui exigent un lien |
| `N` | Ignore ce subreddit et passe au suivant de la liste |
| `NA` | Ignore ce subreddit et tous les suivants nécessitant un lien |

Un subreddit ignoré ne compte pas dans le nombre d'onglets demandé : le script passe au suivant jusqu'à atteindre `--nb` onglets, dans la limite de `nb × FACTEUR_CANDIDATS` subreddits examinés. La liste des subreddits ignorés est affichée à la fin.

Les subreddits qui exigent un lien seulement dans leurs règles écrites (et non dans leurs paramètres techniques) ne sont pas détectables : lis toujours les règles avant de publier.

### Fin d'exécution : quitter ou reprendre

À la fin de chaque exécution (réussie ou en erreur), le script ne se ferme pas et demande :

```
>>> Saisir q pour quitter ou r pour reprendre depuis le début (le fichier d'options sera relu) :
```

| Saisie | Effet |
|---|---|
| `q` | Le script se termine. Chrome reste ouvert. |
| `r` | Tout recommence depuis le début : le fichier d'options est relu (tu peux le modifier avant), puis recherche, vérifications et ouverture des onglets. Un nouveau rapport est écrit. |

Les arguments de la ligne de commande (`--nb`, `--lien`, `--subname`, `--pubauto`, `--file`) restent les mêmes d'une reprise à l'autre. Avec la publication automatique, **`r` republie le post** : modifie le titre ou le contenu avant, sinon tu publieras le même texte une seconde fois dans les mêmes subreddits.

En cas d'erreur (fichier d'options absent, subreddit inaccessible…), le menu s'affiche aussi : corrige le problème puis tape `r`.

### Première utilisation

1. Lance la commande. Chrome s'ouvre sur la page de connexion Reddit.
2. Connecte-toi à la main, vérification anti-bot comprise. Le script reprend tout seul quand tu quittes la page de connexion, ou quand tu appuies sur Entrée dans le terminal.
3. Attends la recherche (quelques dizaines de secondes selon le nombre de mots-clés).
4. Les onglets s'ouvrent avec le formulaire rempli. Relis, choisis un flair si demandé, puis clique sur **Publier**.

Les fois suivantes, la session est conservée dans le profil : la connexion n'est plus demandée.

## Dépannage

| Problème | Solution |
|---|---|
| `Chrome ne répond pas sur le port 9222` | Vérifie le chemin dans `CHROME`. Ferme les instances de Chrome lancées avec ce même profil. |
| `Cannot use import statement outside a module` | Ajoute `"type": "module"` dans `package.json` (`npm pkg set type=module`). |
| `Aucun élément visible pour : pierce/...` | Reddit n'a pas fini de charger, ou l'onglet « Texte » n'est pas affiché. Regarde la capture dans `captures/`. |
| Erreur `429` | Reddit limite les requêtes. Le script patiente 60 s et réessaie. Augmente `DELAI_MS` si ça se répète. |
| Un subreddit est ignoré à tort pour son titre | Vérifie ses règles dans Reddit. La vérification suit les exigences renvoyées par Reddit ; en cas de doute, utilise `--subname` après avoir adapté le titre. |
| `règles de titre non vérifiées` dans le rapport | Reddit n'a pas renvoyé les exigences de ce subreddit. Vérifie le titre à la main avant de publier. |
| Aucun subreddit trouvé | Essaie d'autres mots-clés ou baisse `MIN_ABONNES`. |
| Le lien n'est pas rempli dans un post lien | Le champ URL change selon les versions de Reddit. Inspecte-le dans Chrome et ajoute son sélecteur à la liste `SEL_LIEN`. |
| Le titre ou le contenu n'apparaît pas | Reddit change régulièrement son interface. Inspecte le champ dans Chrome et adapte les sélecteurs dans `preRemplir`. |
