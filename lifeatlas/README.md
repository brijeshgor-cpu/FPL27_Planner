# LifeAtlas

Your life, organised. A private place for the details of everyday life: rates, renewals, policies, dates and what you pay.

**Status: Phase 1, for review.** Use made-up information only. The security design has tests but has not been independently reviewed.

- Local-first: no account, server, analytics or cloud copy.
- Records, history, settings and drafts are encrypted with AES-256-GCM before they are stored.
- Plain HTML, CSS and JavaScript modules, with no build step and no runtime dependencies.

## Run it

```
npm start                              # http://localhost:8080
npm test                               # logic and cryptography (Node 20 or later)
npm run test:e2e                       # the real app in Chromium (needs Playwright)
node test/e2e.cjs security             # or one half: security, layout
```

Choose "Look around with made-up data" for a demo held only in memory.

## Where things are

| Path | What it does |
|---|---|
| `js/core/crypto.js` | Key derivation, key wrapping, encryption |
| `js/core/vault.js` | Unlock, lock, attempt delays, password change, backup, restore |
| `js/core/store.js` | IndexedDB and in-memory storage; sees only ciphertext |
| `js/core/fields.js`, `templates.js` | Field types and starting templates |
| `js/core/records.js` | Records and history |
| `js/core/dates.js`, `events.js` | Calendar arithmetic, important dates |
| `js/core/money.js`, `search.js` | Commitments, local search |
| `js/ui/` | Screens. `dom.js` is the only code that creates elements |
| `sw.js` | Offline copy of the app's own files |

Read next: [security](docs/SECURITY.md), [design](docs/DESIGN.md), [tests](docs/TESTING.md), [limitations](docs/LIMITATIONS.md), [changelog](CHANGELOG.md).
