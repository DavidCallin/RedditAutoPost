# Limitations connues

## V1

### Selector Engine
- Les sélecteurs `pierce/` dépendent de la structure Shadow DOM de Reddit, qui peut changer sans préavis
- Fallback sur aria/text/placeholder si pierce/ échoue, mais une refonte majeure de Reddit peut nécessiter une mise à jour des définitions
- Le flair n'est pas sélectionnable automatiquement : le formulaire reste ouvert et l'utilisateur choisit manuellement

### Publication
- Pas de contournement de CAPTCHA, restrictions anti-bot ou règles Reddit
- Délai minimum de 60 secondes entre publications pour respecter les limites Reddit
- Les règles de titre vérifiées sont uniquement celles exposées par l'API Reddit (pas les règles AutoModerator ou sidebar)
- La détection « lien requis » repose sur `submission_type` de l'API, pas sur les règles écrites

### Comptes
- Connexion manuelle obligatoire (pas de stockage de mot de passe Reddit)
- La session Chrome expire selon les politiques de Reddit (reconexion manuelle nécessaire)
- Pas de rotation automatique de proxy entre comptes

### Worker
- Le worker poll la base toutes les 30 secondes (latence possible sur les publications planifiées)
- Pas encore d'intégration systemd/startup automatique au démarrage du système
- Le worker nécessite Chrome accessible pour exécuter les publications

### Export
- Export des rapports en TXT uniquement dans la V1 (CSV et PDF à venir)

### UI
- Thème clair uniquement (pas de dark mode dans la V1)
- Pas de drag & drop dans le calendrier
- Pas de notifications push système (uniquement toast in-app)

### Packaging
- Icônes placeholder (pas d'icônes de marque fournies)
- Non testé sur macOS (build config présente mais non validée)
- Auto-update non implémenté

### Base de données
- SQLite uniquement (pas de migration vers PostgreSQL/MySQL prévue)
- Pas de chiffrement de la base de données locale
