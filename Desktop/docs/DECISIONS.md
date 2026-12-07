# Technical Decisions — Reddit Post Assistant

## D001: Build System — Vite + electron-builder
Using Vite for the React renderer (fast HMR, TypeScript support) and electron-builder for packaging. This is the most common and well-supported combination for Electron + React apps.

## D002: Project Structure — Colocated src/ with existing code preserved
The existing `connexion-manuelle.js` is kept at root during development for backward compatibility. Its functionality is extracted into TypeScript modules under `src/automation/`. The original file remains functional for users who want CLI-only mode.

## D003: Database Location — Electron app.getPath('userData')
SQLite database stored in the OS-standard user data directory, not in the project folder. This follows Electron best practices and survives app updates.

## D004: Background Worker — Forked Node.js process
The worker is a standalone Node.js script that can run independently of Electron. When Electron is running, it manages the worker via child_process.fork(). The worker can also be started directly via systemd user service (Linux) or Windows startup entry. Communication via Unix domain socket (Linux/macOS) or named pipe (Windows).

## D005: SQLite Concurrency — WAL mode + Worker as write authority
SQLite in WAL mode allows concurrent reads. The worker owns all publication/schedule writes. The UI sends mutations through the worker via IPC. Direct reads from the UI process are allowed for display purposes.

## D006: Selector Engine — Strategy pattern with ordered fallbacks
Each UI element has multiple detection strategies ordered by reliability. Strategies use ARIA roles, labels, text content, placeholders, then CSS selectors as fallback. Configuration is in versioned JSON files separate from business logic.

## D007: Hidden Advanced Page — Keyboard sequence + .env password
Access via Ctrl+Tab then M, D, P sequence (not simultaneous). Password verified server-side only via crypto.timingSafeEqual. Rate-limited with progressive delay. .env excluded from git and never exposed to renderer.

## D008: Chrome Profile Isolation — One profile directory per Reddit account
Each Reddit account gets its own Chrome user data directory under the app's data folder. This prevents cookie mixing and allows concurrent sessions.

## D009: Existing Captures/Reports — Preserved
The existing `captures/` and `rapports/` directories and their contents are preserved. New captures and reports will use the same directories but with the app's data directory as configurable base.
