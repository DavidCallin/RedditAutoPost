# Guide de développement

## Stack technique

| Composant | Technologie |
|---|---|
| Desktop shell | Electron 33 |
| Frontend | React 18 + TypeScript |
| Styling | Tailwind CSS 3 + shadcn/ui |
| State/routing | react-router-dom (HashRouter) |
| ORM | Prisma 6 + SQLite |
| Browser automation | Puppeteer-core 26 |
| Validation | Zod |
| Build (renderer) | Vite 6 |
| Build (main/worker) | tsc |
| Tests | Vitest |
| Packaging | electron-builder |

## Scripts npm

```bash
npm run dev           # Dev mode (main watch + Vite dev server)
npm run build         # Build complet (renderer + main + worker)
npm test              # Tests unitaires
npm run test:watch    # Tests en mode watch
npm run prisma:studio # Interface web Prisma pour la DB
npm run legacy        # Script CLI original
```

## Conventions

### TypeScript
- Strict mode activé
- Path aliases : `@shared/*` → `src/shared/*`, `@renderer/*` → `src/renderer/*`
- Interfaces dans `src/shared/types/`
- Schémas de validation dans `src/shared/validation/`

### IPC
- Canaux définis dans `src/shared/constants/index.ts` (objet `IPC_CHANNELS`)
- Handlers dans `src/main/ipc/handlers.ts`
- Pattern : `handle(channel, zodSchema, callback)` → retourne `{success, data}` ou `{success: false, error}`
- Tout canal doit être dans la whitelist du preload

### Composants UI
- Pattern shadcn/ui : composant wrapper autour de Radix primitives
- Fichiers dans `src/renderer/components/ui/`
- Variants via `class-variance-authority`
- `cn()` helper pour merger les classes Tailwind

### Base de données
- Schéma dans `prisma/schema.prisma`
- Migrations via `npx prisma migrate dev --name description`
- PrismaClient singleton dans `src/main/services/database.ts`
- Soft delete sur Campaign (champ `deletedAt`)

## Ajout d'une nouvelle fonctionnalité

### Nouvelle entité
1. Ajouter le modèle dans `prisma/schema.prisma`
2. `npx prisma migrate dev --name add-entity-name`
3. Ajouter les types dans `src/shared/types/index.ts`
4. Ajouter les schémas Zod dans `src/shared/validation/schemas.ts`
5. Ajouter les canaux IPC dans `src/shared/constants/index.ts`
6. Ajouter les handlers dans `src/main/ipc/handlers.ts`
7. Ajouter le canal dans la whitelist du preload
8. Créer la page dans `src/renderer/pages/`

### Nouveau sélecteur (Selector Engine)
1. Ajouter un `ElementDefinition` dans `src/automation/selector-engine/element-definitions.ts`
2. Définir les stratégies ordonnées par priorité
3. Types de stratégie : `pierce` (Shadow DOM), `aria`, `text`, `placeholder`, `css`

### Nouvelle stratégie pour un élément existant
1. Ajouter à la fin du tableau `strategies` de l'élément
2. Donner une priorité supérieure au dernier existant
3. Les tests vérifient automatiquement l'ordre des priorités

## Tests

```bash
npm test                                    # Tous les tests
npx vitest run tests/unit/title-checker     # Un fichier
npx vitest run --reporter=verbose           # Sortie détaillée
```

Couverture actuelle :
- `title-checker` : 12 tests (toutes les règles)
- `validation-schemas` : 13 tests (campaign, post, account, auth, pagination)
- `element-definitions` : 7 tests (structure, getElement, getActiveStrategies)
- `constants` : 5 tests (unicité canaux, settings, labels)
