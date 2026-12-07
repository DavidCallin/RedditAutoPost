# Project Audit — Reddit Post Assistant

**Date:** 2026-12-07

## Current State

### Repository Structure
```
reddit-post-assistant/
├── connexion-manuelle.js    # Main Puppeteer automation script (~770 lines)
├── package.json             # Minimal: only puppeteer-core dependency
├── package-lock.json
├── subreddits.json          # Generated: search results cache
├── options/
│   └── option.txt           # Configuration: keywords, title, content
├── captures/                # Generated: error screenshots
│   └── publication_ArtNouveau_*.png
├── rapports/                # Generated: execution reports
│   └── rapport_2026-12-04-16-28-11.txt
└── README.md                # Comprehensive CLI documentation
```

### Dependencies
- `puppeteer-core` ^26.0.0 (only dependency)
- Node.js built-in modules: child_process, os, path, fs, readline
- ESM module system (`"type": "module"`)

### Existing Functionality (connexion-manuelle.js)
All implemented and operational:

1. **Chrome Management**: Launch Chrome with dedicated profile, connect via remote debugging port 9222
2. **Manual Login Flow**: Detect login page, wait for manual authentication, auto-detect when login completes
3. **Subreddit Search**: Search Reddit JSON API by keywords, paginate results, filter by subscribers/type/NSFW
4. **Direct Targeting**: `--subname` flag to target a specific subreddit without search
5. **Rule Verification**: Read post requirements via Reddit API, verify title length/required strings/blacklisted strings/regex patterns
6. **Link Detection**: Detect subreddits requiring link-only submissions via `submission_type`
7. **Form Pre-filling**: Fill title, content (text posts) or URL (link posts) using pierce/ selectors for Shadow DOM
8. **Auto-publishing**: Click publish button, wait for /comments/ URL, with flair detection
9. **Report Generation**: Detailed TXT reports with statuses (published, ready, ignored, errors)
10. **Screenshots**: Capture errors for debugging
11. **Interactive Loop**: q to quit, r to restart with re-read options

### Configuration via CLI Args
- `--nb=N`: number of subreddits
- `--lien=url`: link for link-only subreddits
- `--subname=Name`: target specific subreddit
- `--pubauto=on|off`: enable/disable auto-publish
- `--file=path`: alternative options file

### Hardcoded Constants (to be made configurable)
- `CHROME`: Chrome binary path
- `PROFIL`: Chrome profile directory
- `PORT`: Debug port (9222)
- `NB_ONGLETS_DEFAUT`: 3
- `DELAI_PUBLICATIONS_MS`: 60000
- `FACTEUR_CANDIDATS`: 3
- `PAGES_MAX`: 2
- `MIN_ABONNES`: 1000
- `DELAI_MS`: 7000

### Selectors Used (fragile, need Selector Engine)
- `pierce/textarea[name="title"]` — title field
- `pierce/div[contenteditable="true"]` — content editor
- `pierce/textarea[name="link"]` and variants — URL field
- `pierce/button` with text matching /publier|post|poster/ — submit button

### What's Missing for V1
- No Electron shell, no GUI
- No database (SQLite/Prisma)
- No campaign management
- No multi-account support (single hardcoded profile)
- No scheduling/calendar
- No background worker
- No publication queue UI
- No history browser
- No settings UI
- No Selector Engine (direct selectors only)
- No .gitignore
- No TypeScript
- No tests

### Risks
- The pierce/ selectors are Reddit-version-specific and can break
- Single Chrome profile means single account
- No duplicate prevention
- No crash recovery
- No data persistence beyond flat files
