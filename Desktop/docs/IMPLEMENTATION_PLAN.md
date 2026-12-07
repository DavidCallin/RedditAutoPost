# Implementation Plan — Reddit Post Assistant

## Phase 1: Foundation (Steps A-B)
1. Initialize Electron + React + TypeScript project alongside existing code
2. Set up Tailwind CSS + shadcn/ui
3. Configure Vite for renderer, electron-builder for packaging
4. Set up Prisma with SQLite (user data directory)
5. Create database schema and initial migration
6. Build secure IPC layer (preload + typed channels + Zod validation)
7. Verify app starts with blank shell

## Phase 2: UI (Step C)
1. App shell: sidebar navigation, layout, routing
2. Dashboard with real statistics from DB
3. Campaigns CRUD with status transitions
4. Publications and drafts editor
5. Subreddits search results and management
6. Reddit accounts with profile management
7. Calendar view (month/week/day)
8. Publication queue with status tracking
9. History and reports with export (TXT/CSV/PDF)
10. Settings page (all configurable constants)

## Phase 3: Selector Engine (Step D)
1. Extract selectors from connexion-manuelle.js into element definitions
2. Build multi-strategy detection with priority ordering
3. Validation layer (uniqueness, visibility, enabled state)
4. Diagnostic tools and test fixtures
5. Hidden advanced page with secret keyboard sequence access

## Phase 4: Automation Integration (Step E)
1. Refactor connexion-manuelle.js into importable TypeScript modules
2. Browser manager service (launch, connect, profiles)
3. Account/session service
4. Search service
5. Rule verification service
6. Form filling service (via Selector Engine)
7. Publishing service
8. Event emitter for real-time UI updates

## Phase 5: Background Worker (Steps F)
1. Independent Node.js worker process
2. IPC protocol (Unix socket / named pipe)
3. Scheduler with persistence
4. Auto-start on user session (systemd user / Windows startup)
5. System tray integration
6. Duplicate prevention and crash recovery
7. Missed task reconciliation

## Phase 6: Finalization (Steps G-H)
1. Reports from real data with valid exports
2. Unit tests, integration tests, IPC contract tests
3. Build configuration for Linux/Windows
4. Documentation
