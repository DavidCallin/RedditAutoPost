# Guide utilisateur

## Démarrage

1. Lancez l'application (`npm start` ou double-clic sur l'exécutable packagé)
2. L'application s'ouvre sur le Dashboard

## Navigation

La barre latérale gauche donne accès aux 9 sections principales :
- **Dashboard** — Vue d'ensemble
- **Campagnes** — Gestion des campagnes
- **Posts** — Éditeur de contenu
- **Subreddits** — Base de subreddits
- **Comptes** — Comptes Reddit
- **Calendrier** — Planification
- **File d'attente** — Publications en cours
- **Historique** — Rapports et logs
- **Paramètres** — Configuration

## Comptes Reddit

### Ajouter un compte
1. Allez dans **Comptes**
2. Cliquez **Ajouter un compte**
3. Entrez le nom d'utilisateur Reddit
4. Cliquez **Ouvrir le navigateur** sur la carte du compte
5. Connectez-vous manuellement dans la fenêtre Chrome qui s'ouvre
6. La session est conservée dans un profil Chrome dédié

L'application ne stocke jamais votre mot de passe Reddit. Chaque compte a son propre profil Chrome isolé.

### Vérifier une session
Cliquez **Vérifier la session** pour tester si le cookie de connexion est toujours valide.

## Campagnes

### Créer une campagne
1. Allez dans **Campagnes** → **Nouvelle campagne**
2. Remplissez : nom, description, compte Reddit, mots-clés
3. Configurez le nombre de subreddits cibles et le mode de publication
4. Ajoutez le titre (300 caractères max) et le contenu
5. Sauvegardez

### Statuts
- **Brouillon** — En cours de rédaction
- **En préparation** — Recherche de subreddits
- **En attente de validation** — Subreddits trouvés, en attente de confirmation
- **Planifiée** — Publication programmée
- **En cours** — Publication en cours
- **Terminée** — Toutes les publications effectuées
- **Terminée avec erreurs** — Certaines publications ont échoué
- **Annulée** — Campagne annulée

## Posts

Créez des posts réutilisables entre campagnes :
- **Brouillons** — Posts en cours de rédaction
- **Modèles** — Posts réutilisables comme base
- Types : texte ou lien

## Calendrier

Vue mensuelle des publications planifiées. Cliquez sur un jour pour voir les publications prévues.
Basculez en vue liste pour un aperçu chronologique.

## File d'attente

Suivi en temps réel des publications :
- Onglet **Active** — Publications en cours d'exécution
- Onglet **Toutes** — Historique complet avec statuts
- Action **Annuler** disponible sur les publications en attente

## Historique

- **Rapports** — Résumé de chaque exécution (succès, échecs, ignorés)
- **Logs** — Détail technique de chaque opération

## Paramètres

### Recherche
- Nombre de subreddits par recherche
- Nombre minimum d'abonnés

### Publication
- Mode de publication (manuel/automatique)
- Délai entre publications

### Chrome
- Port de debug (défaut : 9222)
- Chemin de l'exécutable Chrome

### Worker
- Démarrage automatique
- Intervalle de vérification

## Paramètres avancés

Accès réservé aux administrateurs :
1. Tapez la séquence `Ctrl+Tab` → `M` → `D` → `P` (dans les 5 secondes)
2. Entrez le mot de passe configuré dans `.env`
3. Accès au statut du Selector Engine et aux logs de détection

## System Tray

Fermer la fenêtre ne quitte pas l'application : elle se réduit dans le System Tray.
- Clic droit sur l'icône → **Afficher** ou **Quitter**
- Le Background Worker continue de fonctionner même fenêtre fermée
