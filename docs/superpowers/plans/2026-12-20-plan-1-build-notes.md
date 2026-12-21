# Plan 1 build notes

Decisions made while building Plan 1 (each says what changed from the plan and what it costs if wrong).

- Spec: Claude Doc "Sari-Sari Store App: Design" (https://claude.ai/artifact/BNS2JAeWwsQGvpVi4pmsUW), not on disk; plan Global Constraints carry its values. Rulings made without the spec file are provisional.
- Task 1: Ruling: scaffold in the existing repo root, not a new `sarisari` subfolder (`npm create vite@latest .`), and skip `git init` — the repo already exists on branch plan-1-local-store — repo layout in the plan assumes the project root is the repo root — costs nothing if wrong, only a path.
- Task 1: Ruling: keep the Vite template's oxlint (.oxlintrc.json, `npm run lint`) instead of adding ESLint + eslint.config.js, and recommend the Oxc VS Code extension (oxc.oxc-vscode) instead of ESLint — the current template ships oxlint and a second linter would be redundant — if wrong the owner swaps one extension and one config file.
- Task 1: Ruling: the plan's "VS Code check" (Vitest panel, Run Task, F5) cannot run in this sandbox; config files are validated as JSON and the same commands pass in the terminal — the owner runs the check on first opening the folder; if a file is wrong the cost is a small edit.
- Task 1: Ruling: TypeScript 7, React 19 and Vite 8 are what npm resolved today (plan says use resolved versions) — newest majors may break some libraries; tests and build pass so far.
- Task 3: Ruling: sale payment is a Zod discriminated union (cash with optional tenderedCentavos, online with required wallet and reference) instead of one object with optional fields — makes the "online needs a reference" rule structural — costs nothing, same accepted inputs as the plan.
- Task 3: Ruling: also export `ALL_PERMISSIONS` from permissions.ts so the owner test can loop every permission — tiny extra export — none.
- Task 4: Ruling: row types (ProductRow, StockRow, SaleRow, PhotoRow) are defined in src/db/schema.ts and re-exported from projections.ts in Task 5 — the Dexie class needs them and projections.ts imports the class, so defining them there would be circular — none if wrong, imports only.
- Task 4: Ruling: `ensureDevice` and `appendEvent` use the same plain Dexie transactions; payload is validated before the transaction opens — an invalid payload never touches the database — none.
- Task 5: Ruling: the products table is keyed by `productId` (`&productId, name`), not `&id` as the Task 4 interface says — ProductRow carries the product.saved payload, which has `productId`, no `id` — none; callers use `db.products.get(productId)`.
- Task 5: Ruling: added src/test/fixtures.ts (productPayload, later salePayload) shared by tests — avoids repeating payload objects — none.
- Task 6: Note: `voiding_unknown_sale_is_ignored` passed before the implementation (nothing was applied yet); it still guards the behaviour after it.
- Task 6: Ruling: a repeated sale.created for an existing saleId is ignored (extra test) — prevents double stock subtraction when the same sale arrives twice — none.
- Task 7: Ruling: voidSale returns without recording when the sale is already voided, and throws for an unknown sale — keeps the event log free of no-op voids — none.
- Task 7: Ruling: saveProduct needs product.price when the cost changes or when sell options are added, removed or re-priced (not for renames or other edits) — the plan only says "changing any sell-option price or the cost" — small clarification; easy to loosen.
- Task 8: Note: shrinkPhoto uses an <img> decode plus canvas (browser applies the photo's rotation) and is not unit-tested here (jsdom has no canvas) — checked on the iPhone in Task 14 as the plan says.
- Task 9: Ruling: `t(key, params?)` now fills {placeholders} (needed for 'Photo saved ({kb} KB)') — backward compatible with Task 1 — none.
- Task 9: Ruling: added src/ui/ui.css (shared large-touch-target styles) — imported once by the app in Task 12 — none.
- Task 11: Ruling: SalesList computes "today" inside its live query (not during render) — avoids a React purity warning — the list only refreshes when sales change, so a screen left open past midnight keeps showing yesterday until the next sale; fine for Plan 1, note for Plan 4 (dashboard).
- Task 11: Ruling: tiles are one per sell option (Stick and Pack of 20 are separate tiles); photo-less products show their first letter — the plan said "photo tiles" without detail — easy to restyle.
- Task 12: Ruling: App takes an optional `open` prop and always renders the h1, so the error and title tests are deterministic — none.
- Task 12: Ruling: extra Shell.test.tsx (banner, tab switching) beyond the two files the plan lists — covers the persistence banner requirement — none.
- Task 13: Ruling: Step 5 (offline check in Chrome DevTools) cannot run here — no browser in this sandbox and none can be downloaded. Substituted: check-pwa.mjs verifies that every file in the service worker's precache list exists in dist, and `vite preview` serves index, manifest, sw.js and icons with 200 and the right content types. The real offline check is left to the owner (Step 5 as written in the plan) — if the service worker misbehaves in a real browser the fix is in vite.config.ts.
- Task 13: Ruling: the manifest has the two plan icons only (192, 512, no maskable one) and the update banner lives in main.tsx (not App) so tests do not need the virtual PWA module — none.
- Task 13: Ruling: icons are simple generated storefront pictures (blue, awning, door), placeholders until the owner has a logo — none.
