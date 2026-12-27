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

Deployed at https://dark-bread-5bad.rlphvktrmsdg.workers.dev (Cloudflare Workers, static files).

**iPhone 11 (December 22, 2026)**

- Passed: add a product with a camera photo (photo shrank to 41 KB, under the 100 KB goal), photo shows as the
  Sell tile, cash sale with change (paid 300 on 270, change 30), receipt number with the device code,
  void with reason, stock count, category dropdown.
- Passed: installed to the Home Screen; the yellow "may clear data" banner is gone in the installed app.
- Found: the product form was wider than the screen. Fixed in `ui.css` (grid columns with `minmax(0, ...)`).
- Not done yet: airplane-mode check, closing and reopening 3 times.

**iPad:** not done yet.

## Deploy to Cloudflare Pages (free) - the first way, used until Plan 2A

The built app is plain static files in `dist`. An iPhone needs a secure (https) address to install it
and use the camera, so the device check (Task 14) uses a deployed copy.

1. Create a free account at https://dash.cloudflare.com (no payment card is asked for static hosting).
2. Build: `npm run build`
3. Upload, either way:
   - **Drag and drop (easiest):** Cloudflare dashboard, Workers & Pages, Create, Pages,
     Upload assets. Choose a project name (it becomes `NAME.pages.dev` and must be unique),
     then drag the whole `dist` folder in and press Deploy.
   - **Command line:** `npx wrangler login`, then
     `npx wrangler pages deploy dist --project-name NAME`
4. Open `https://NAME.pages.dev` on the iPhone or iPad in Safari, then Share, Add to Home Screen.

To update the app later, run `npm run build` again and upload `dist` again.

The address is public, so anyone with the link can open the app. In this version the data stays on
each device, so they would see an empty store. Sign-in arrives in Plan 2.

## Deploy with wrangler (from Plan 2A)

The app and its API are one Cloudflare Worker (`wrangler.jsonc`). The API needs two secrets, so
drag and drop no longer works; deploy from the terminal instead. The web address stays the same.

One time:

1. `npx wrangler login` (opens a browser to sign in to Cloudflare).
2. `npx wrangler secret put DATABASE_URL` and paste the Neon connection string.
3. `npx wrangler secret put SETUP_CODE` and type a long random code. You use it once, to create the owner.
4. Put the same `DATABASE_URL=...` line in a file named `.env` (git ignores it), then run
   `npm run db:migrate`. It prints `applied 001_accounts.sql`; running it again prints `skipped`.

Every time you change the app or the API: `npm run deploy` (it builds, then deploys).

Try the API on your computer without deploying: copy `.dev.vars.example` to `.dev.vars`, run
`npm run build`, then `npm run dev:api` and open http://localhost:8787/api/health.

## Tests

- `npm test` runs the app tests and the server tests.
- `npm run test:app` and `npm run test:server` run one half.
- `npm run typecheck:server` checks the server code's types.

## Forgot the owner's password

Run `npm run owner:reset` (real store) or `npm run owner:reset:local` (test server). It lists the accounts,
so it also helps if you forgot the username. See `docs/forgot-password.md`.
