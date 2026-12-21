# Sari-Sari Store App

Offline-first point of sale and inventory app for a small store. Installable web app (PWA) for iPhone 11 or newer and iPad.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # all tests
npm run build    # production build
```

## VS Code

Open this folder in VS Code and accept the recommended extensions (Oxc linter, Prettier, Vitest).
Terminal, Run Task offers `dev`, `test` and `build:pwa`. Run and Debug offers
`Debug current test file` and `Chrome: debug app`.

## Plans

Build plans live in `docs/superpowers/plans/`.

Plan 1 (local store, works offline on one device): Tasks 1 to 13 are built and tested.
Task 14 (check on a real iPhone 11 and iPad) is waiting for the owner. Decisions made while
building are in `docs/superpowers/plans/2026-12-20-plan-1-build-notes.md`.

This version keeps its data only on the device it runs on. Do not use it for real sales
until Plan 2 (cloud sync and sign-in) is done.

## Device check

Not done yet. Task 14 records the results here.
