# Plan 2A, Tasks 1 to 7: what you do

Tasks 1 to 7 are the server side (the API, the accounts database logic, the deployment setup).
You will not see anything new inside the app yet. The app screens come in Tasks 8 to 11.

## Once: apply the update

1. Stop the dev server if it is running (click the terminal, press Ctrl+C).
2. Extract the zip over your project folder (the one with `package.json`). Choose Replace.
3. In the VS Code terminal run `npm install`. This adds the tools the server needs (Cloudflare's
   `wrangler`, the Neon database driver, and a test database). It takes a minute or two.
   Warnings about "moderate vulnerabilities" are about developer tools, not the app. `npm audit --omit=dev`
   reports 0 for what ships.

## Then check each task

Run the command, compare with "You should see". If a number is different, tell me which task and paste the output.

| Task | What it is                    | Command                                                                                     | You should see               |
| ---- | ----------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------- |
| 1    | Empty API with a health check | `npm run test:server -- server/src/app.test.ts`                                             | `5 passed`                   |
| 2    | Database tables for accounts  | `npm run test:server -- server/src/db.test.ts`                                              | `6 passed`                   |
| 3    | Sign-in, lockout, sessions    | `npm run test:server -- server/src/auth.test.ts`                                            | `11 passed`                  |
| 4    | Users and devices             | `npm run test:server -- server/src/users.test.ts` then `... server/src/devices.test.ts`     | `14 passed`, then `4 passed` |
| 5    | The API routes                | `npm run test:server -- server/src/routes.test.ts`                                          | `15 passed`                  |
| 6    | Neon connection, migrations   | `npm run test:server -- server/src/neonDb.test.ts` then `... server/src/migrations.test.ts` | `2 passed`, then `4 passed`  |
| 7    | Worker entry, deploy setup    | `npm run test:server -- server/src/index.test.ts`                                           | `3 passed`                   |

Everything at once: `npm test`. You should see the app tests (18 files, 106 tests) and then the server
tests (9 files, 64 tests), all passing.

Type check for the server code: `npm run typecheck:server`. It prints nothing after the command line when it is fine.

## Task 7 extra: see the Worker run on your computer

1. Copy `.dev.vars.example` to a new file named `.dev.vars` (any text is fine for this check).
2. `npm run build`
3. `npm run dev:api`. Wait for "Ready on http://localhost:8787".
4. In your browser open:
   - http://localhost:8787/api/health : shows `{"ok":true}`
   - http://localhost:8787/ : shows the Sari-Sari Store app
   - http://localhost:8787/nothing-here : shows `Not found`
5. Stop it with Ctrl+C.

Optional: `npx wrangler deploy --dry-run --outdir out` builds the deployment without sending anything.
It should list `env.ASSETS` and say `--dry-run: exiting now`. Delete the `out` folder afterwards.

## What is next

Tasks 8 to 11 add the app screens: sign-in, first-owner setup, Settings with Users and Devices.
Task 12 is the live setup (Neon account, secrets, deploy) and I will walk you through it.
