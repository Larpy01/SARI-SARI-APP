# Kasari Store App: Plan 1, Local Store

December 20, 2026. Implements phase 1 of the approved Kasari Store App: Design (https://claude.ai/artifact/BNS2JAeWwsQGvpVi4pmsUW).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One device runs the store offline: add products with photos, receive and count stock, sell for cash or GCash/Maya, and void sales. Every action is an append-only event, so Plan 2 can add sync without changing data shapes.

**Architecture:** React screens call small command functions. A command checks the user's permission, validates the input and records one event. Recording an event stores it and updates the local tables (products, stock, sales, settings) in one IndexedDB transaction. The tables can be rebuilt from the events at any time.

**Tech Stack:** React + TypeScript + Vite, Dexie (IndexedDB), Zod, vite-plugin-pwa, Vitest + fake-indexeddb + Testing Library.

**Spec:** the design doc linked above (sections 5 to 9 and 13).

**How the work is staged.** The design has 7 phases. Each gets its own plan, written after the previous one ships so it reflects what was learned. This plan covers phase 1 only. Its app is for testing, not for real sales: until Plan 2 adds cloud sync, the data lives only on the device, and sync is also the backup.

## Global Constraints

- Money is whole centavos (integers), shown as pesos with the peso sign. Time is stored in UTC and shown in Asia/Manila.
- Targets are iPhone 11 or newer and iPads, installed to the Home Screen. Android is not a target.
- Stack: React + TypeScript with Vite, a PWA, Dexie for the local database, Zod for data shapes.
- Events are append-only, never edited or deleted. Each has a unique time-sortable ID made on the device (UUIDv7), a device ID, a user ID, a per-device counter, a type, a JSON payload and the device time.
- Stock is kept in the smallest unit (pieces). Pack-breaking uses sell options such as Stick or Pack of 20.
- Selling at zero stock is allowed at the start through an owner setting that is on by default. When it is off, a device refuses a sale larger than its own count.
- A missing connection never blocks a sale.
- Receipt numbers look like DEVICECODE-yyyymmdd-0001, so devices never collide.
- Checks use permissions, not role names. Roles in this plan: Owner and Cashier.
- Product photos are shrunk on the device before they are stored.
- Every visible label comes from one English file, so Filipino and Bisaya can be added later.
- No secret keys in the browser app.
- The editor is VS Code. The project carries its own .vscode folder, so tests, linting and formatting work as soon as the folder is opened.

## Review Focus

The failure modes the spec implies, most likely first. Each has a test in the task named.

1. Double-tap on Pay creates one sale, never two (Tasks 7 and 11).
2. A product price edited after a sale does not change that old sale (Task 6).
3. Voiding a sale twice restores stock once (Task 6).
4. Browser storage that cannot open, or is not persistent, shows a readable message, never a blank screen (Task 12).
5. A sale at 11:30 pm Manila time belongs to that day, not the next UTC day (Task 2).

## File Structure

```
package.json, vite.config.ts, index.html, README.md, scripts/check-pwa.mjs
.vscode/extensions.json, settings.json, launch.json, tasks.json
eslint.config.js, .prettierrc
src/main.tsx, App.tsx, session.ts
src/i18n/en.ts, t.ts
src/domain/money.ts, time.ts, ids.ts, receipt.ts, events.ts, permissions.ts
src/db/schema.ts, eventStore.ts, projections.ts, record.ts, safeOpen.ts
src/commands/index.ts, errors.ts
src/media/photo.ts
src/ui/Shell.tsx, SyncBadge.tsx, ProductsScreen.tsx, ProductForm.tsx,
       StockScreen.tsx, SellScreen.tsx, SalesList.tsx
```

Tests sit beside their files as name.test.ts or name.test.tsx. Run a single file with `npx vitest run <path>`.

## Developer setup (VS Code)

Done once on the owner's computer (Windows, Mac or Linux). Task 1 creates the project files that belong to this setup.

- [ ] **Install the tools** from their official sites: Node.js (current LTS), Git, and Visual Studio Code.
- [ ] **Install three VS Code extensions:** ESLint (`dbaeumer.vscode-eslint`), Prettier (`esbenp.prettier-vscode`) and Vitest (`vitest.explorer`). Task 1 lists them in `.vscode/extensions.json`, so VS Code offers them automatically when the folder is opened.
- [ ] **Get the project into VS Code.** I build the project in this chat and give it to you as a zip. Unzip it, run `code .` inside the folder (or File, Open Folder), then run `npm install` in the VS Code terminal. If the zip includes the git history, use Source Control, Publish Branch to put it on a new GitHub repository.

The `.vscode` folder holds four files:

- `extensions.json`: recommends the three extensions above.
- `settings.json`: format on save with Prettier, LF line endings, and the project's own TypeScript version.
- `tasks.json`: three tasks in Terminal, Run Task: `dev` (`npm run dev`), `test` (`npx vitest run`) and `build:pwa` (`npm run build && npm run check:pwa`).
- `launch.json`: `Debug current test file` (runs the open test file under the debugger) and `Chrome: debug app` (opens http://localhost:5173 with breakpoints working in VS Code).

**Daily workflow.** Start the `dev` task and open http://localhost:5173. Run or debug tests from the Vitest flask icon in the sidebar, or with the `test` task. Commit from the Source Control panel.

**VS Code check (part of Task 1, Step 5).** Expected: the Vitest panel lists the App test and shows it passing; the `test` task finishes green; F5 on `Chrome: debug app` opens the app.

**Phone testing.** Running `npm run dev -- --host` lets a phone on the same Wi-Fi open the layout. Camera and Add to Home Screen checks use the deployed HTTPS address from Task 14 instead, not the laptop's dev server.

## Tasks

### Task 1: Project scaffold

**Files:**

- Create: package.json, vite.config.ts, index.html, src/main.tsx, src/App.tsx, src/i18n/en.ts, src/i18n/t.ts, README.md, .vscode/extensions.json, .vscode/settings.json, .vscode/launch.json, .vscode/tasks.json, eslint.config.js, .prettierrc
- Test: src/App.test.tsx

**Interfaces:**

- Produces: `t(key: keyof typeof en): string` in src/i18n/t.ts. `en` contains `'app.title': 'Kasari Store'`. Later tasks add their labels to en.ts and read them through `t`.

- [ ] **Step 1: Create the project**

```bash
npm create vite@latest sarisari -- --template react-ts
cd sarisari
npm install dexie dexie-react-hooks zod
npm install -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event fake-indexeddb vite-plugin-pwa
git init
```

Use the versions npm resolves and commit package-lock.json. Configure Vitest with environment jsdom and a setup file that imports `@testing-library/jest-dom` and `fake-indexeddb/auto`.

- [ ] **Step 2: Write the failing test**

```tsx
it('shows the app title', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Kasari Store' })).toBeInTheDocument()
})
```

- [ ] **Step 3: Run `npx vitest run src/App.test.tsx`.** Expected: FAIL (heading not found).
- [ ] **Step 4: Implement** App with an h1 from `t('app.title')`, and the `t` helper.
- [ ] **Step 5: Run the test again, then `npm run build`.** Expected: PASS, and the build exits 0. Then run the VS Code check from Developer setup.
- [ ] **Step 6: Commit** with message `scaffold app`.

### Task 2: Money, time, ids, receipt numbers

**Files:**

- Create: src/domain/money.ts, time.ts, ids.ts, receipt.ts
- Test: src/domain/money.test.ts, time.test.ts, ids.test.ts, receipt.test.ts

**Interfaces:**

- Produces:
  - `type Centavos = number` (integer)
  - `pesosToCentavos(input: string): Centavos | null`
  - `formatPeso(c: Centavos): string`
  - `businessDay(iso: string): string` (YYYY-MM-DD in Asia/Manila)
  - `newId(): string` (UUIDv7)
  - `receiptNumber(deviceCode: string, businessDay: string, sequence: number): string`

- [ ] **Step 1: Write the failing tests**

```ts
expect(pesosToCentavos('12.50')).toBe(1250)
expect(pesosToCentavos('12.5')).toBe(1250)
expect(pesosToCentavos('75')).toBe(7500)
expect(pesosToCentavos('12.505')).toBeNull()
expect(pesosToCentavos('-1')).toBeNull()
expect(pesosToCentavos('abc')).toBeNull()
expect(pesosToCentavos('')).toBeNull()
expect(formatPeso(123450)).toBe('₱1,234.50')
expect(formatPeso(800)).toBe('₱8.00')
// review focus 5
expect(businessDay('2026-12-20T15:30:00Z')).toBe('2026-12-20') // 11:30 pm Manila
expect(businessDay('2026-12-20T16:10:00Z')).toBe('2026-12-21') // 12:10 am Manila
expect(receiptNumber('TAB1', '2026-12-20', 7)).toBe('TAB1-20261220-0007')
// newId: 36 characters, character at index 14 is '7', and an id made 1 ms later sorts after the first (use fake timers)
```

- [ ] **Step 2: Run `npx vitest run src/domain`.** Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** the six functions. Parse pesos with a regex, not floating point. Use `Intl.DateTimeFormat` with `timeZone: 'Asia/Manila'` for `businessDay`. `newId` writes the 48-bit millisecond time into the first 12 hex digits, then random bits.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `money, time, ids`.

### Task 3: Event shapes and permissions

**Files:**

- Create: src/domain/events.ts, src/domain/permissions.ts
- Test: src/domain/events.test.ts, src/domain/permissions.test.ts

**Interfaces:**

- Produces in events.ts:
  - `type StoreEventType = 'product.saved' | 'stock.received' | 'stock.adjusted' | 'sale.created' | 'sale.voided' | 'settings.changed'`
  - `interface StoreEvent { id: string; deviceId: string; userId: string; deviceSeq: number; type: StoreEventType; payload: unknown; occurredAt: string; syncState: 'pending' | 'confirmed'; serverSeq?: number }`
  - `interface SellOption { id: string; label: string; pieces: number; priceCentavos: number }`
  - `interface SaleLine { productId: string; optionId: string; name: string; label: string; pieces: number; qty: number; unitPriceCentavos: number }`
  - `payloadSchemas: Record<StoreEventType, z.ZodTypeAny>` and `parsePayload(type: StoreEventType, payload: unknown): unknown`
  - Payloads: `product.saved` {productId, name, brand?, category?, barcodes: string[], sellOptions: SellOption[] (at least 1), costCentavos: number | null, reorderLevel, ageRestricted, active, photoId: string | null}; `stock.received` {productId, pieces}; `stock.adjusted` {productId, deltaPieces, reason: 'count' | 'damaged' | 'expired' | 'other'}; `sale.created` {saleId, receiptNo, lines: SaleLine[], totalCentavos, payment: {method: 'cash' | 'online', tenderedCentavos?, wallet?: 'gcash' | 'maya' | 'other', reference?}}; `sale.voided` {saleId, reason}; `settings.changed` {key: 'allowSellAtZero', value: boolean}
- Produces in permissions.ts:
  - `type Role = 'owner' | 'cashier'`
  - `type Permission = 'sale.create' | 'sale.void' | 'product.add' | 'product.price' | 'stock.receive' | 'stock.adjust' | 'settings.manage'`
  - `can(role: Role, permission: Permission): boolean`

- [ ] **Step 1: Write the failing tests**

```ts
expect(() => parsePayload('product.saved', { ...validProduct, sellOptions: [] })).toThrow()
expect(() =>
  parsePayload('product.saved', {
    ...validProduct,
    sellOptions: [{ id: 'a', label: 'Piece', pieces: 1, priceCentavos: -1 }],
  }),
).toThrow()
expect(() => parsePayload('stock.received', { productId: 'p', pieces: 1.5 })).toThrow()
expect(() =>
  parsePayload('stock.adjusted', { productId: 'p', deltaPieces: 0, reason: 'count' }),
).toThrow()
expect(() =>
  parsePayload('sale.created', { ...validSale, payment: { method: 'online', wallet: 'gcash' } }),
).toThrow() // reference required
expect(() => parsePayload('sale.created', { ...validSale, totalCentavos: 1 })).toThrow() // total must equal the sum of lines
expect(parsePayload('stock.received', { productId: 'p', pieces: 20 })).toEqual({
  productId: 'p',
  pieces: 20,
})
// permissions
for (const p of ['product.price', 'sale.void', 'stock.adjust', 'settings.manage'])
  expect(can('cashier', p)).toBe(false)
for (const p of ['sale.create', 'product.add', 'stock.receive'])
  expect(can('cashier', p)).toBe(true)
// the owner can do every permission
```

- [ ] **Step 2: Run `npx vitest run src/domain/events.test.ts src/domain/permissions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** the schemas with Zod (integers for pieces and centavos; `refine` for the reference and total rules) and a permission map matching the design's table.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `event shapes and permissions`.

### Task 4: Local database and event store

**Files:**

- Create: src/db/schema.ts, src/db/eventStore.ts
- Test: src/db/eventStore.test.ts

**Interfaces:**

- Consumes: `StoreEvent`, `StoreEventType`, `parsePayload`, `newId`.
- Produces:
  - `class StoreDb extends Dexie` with tables `events`, `products`, `photos`, `stock`, `sales`, `settings`, `meta`
  - Dexie indexes: events `&id, deviceSeq, serverSeq, syncState`; products `&id, name`; photos `&id`; stock `&productId`; sales `&id, businessDay, voidedAt`; settings `&key`; meta `&key`
  - `openStoreDb(name?: string): StoreDb`
  - `interface AppendInput { id?: string; type: StoreEventType; payload: unknown; userId: string }`
  - `appendEvent(db: StoreDb, input: AppendInput): Promise<StoreEvent>`
  - `pendingEvents(db: StoreDb): Promise<StoreEvent[]>`
  - `ensureDevice(db: StoreDb): Promise<{ deviceId: string; deviceCode: string }>` (deviceCode = last 4 hex digits of the device ID, uppercase)

- [ ] **Step 1: Write the failing tests** (a fresh `openStoreDb('test-' + newId())` per test)

```ts
const a = await appendEvent(db, {
  type: 'stock.received',
  payload: { productId: 'p', pieces: 5 },
  userId: 'u1',
})
const b = await appendEvent(db, {
  type: 'stock.received',
  payload: { productId: 'p', pieces: 1 },
  userId: 'u1',
})
expect([a.deviceSeq, b.deviceSeq]).toEqual([1, 2])
expect(a.deviceId).toBe(b.deviceId)
expect(a.syncState).toBe('pending')
expect((await pendingEvents(db)).length).toBe(2)
// same id twice stores one row and returns the first event
const c1 = await appendEvent(db, {
  id: 'fixed',
  type: 'stock.received',
  payload: { productId: 'p', pieces: 2 },
  userId: 'u1',
})
const c2 = await appendEvent(db, {
  id: 'fixed',
  type: 'stock.received',
  payload: { productId: 'p', pieces: 2 },
  userId: 'u1',
})
expect(c2.deviceSeq).toBe(c1.deviceSeq)
expect(await db.events.count()).toBe(3)
await expect(
  appendEvent(db, { type: 'stock.received', payload: { productId: 'p', pieces: 0 }, userId: 'u1' }),
).rejects.toThrow()
expect((await ensureDevice(db)).deviceCode).toMatch(/^[0-9A-F]{4}$/)
```

- [ ] **Step 2: Run `npx vitest run src/db/eventStore.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** the schema and the three functions. `appendEvent` runs in one Dexie transaction: check for an existing id, validate the payload, read and increment `deviceSeq` in `meta`, then add the row with `occurredAt = new Date().toISOString()`.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `local db and event store`.

### Task 5: Catalog and stock tables built from events

**Files:**

- Create: src/db/projections.ts, src/db/record.ts
- Test: src/db/projections.test.ts

**Interfaces:**

- Consumes: `StoreDb`, `appendEvent`, `AppendInput`, `parsePayload`.
- Produces:
  - `interface ProductRow` (the product.saved payload plus `updatedAt: string`)
  - `interface StockRow { productId: string; pieces: number }` (signed)
  - `isMismatch(r: StockRow): boolean` (pieces below zero)
  - `availablePieces(r: StockRow | undefined): number` (never below zero)
  - `orderEvents(events: StoreEvent[]): StoreEvent[]` (confirmed events by serverSeq first, then pending by deviceSeq)
  - `applyEvent(db: StoreDb, e: StoreEvent): Promise<void>` (call inside a transaction)
  - `rebuildProjections(db: StoreDb): Promise<void>` (clears products, stock, sales, settings, then replays all events in order)
  - `recordEvent(db: StoreDb, input: AppendInput): Promise<StoreEvent>` in record.ts (one transaction: `appendEvent` then `applyEvent`, and a repeated id does not apply twice)

- [ ] **Step 1: Write the failing tests**

```ts
// product.saved creates a row; a second product.saved for the same productId updates the name
// stock.received 20 then stock.adjusted delta -3 gives stock.pieces === 17
// rebuild equals incremental: record 6 mixed events, snapshot the four tables, call rebuildProjections, expect equal tables
// orderEvents puts { syncState: 'confirmed', serverSeq: 9 } before { syncState: 'pending', deviceSeq: 1 }
// recordEvent with the same id twice leaves stock.pieces unchanged after the second call
```

- [ ] **Step 2: Run `npx vitest run src/db/projections.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** `applyEvent` for the three catalog and stock event types (sale and settings events are added in Task 6), plus the helpers.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `catalog and stock projections`.

### Task 6: Sales and settings tables, voids

**Files:**

- Modify: src/db/projections.ts
- Test: src/db/sales.test.ts

**Interfaces:**

- Consumes: `applyEvent`, `recordEvent`, `StockRow`, `isMismatch`.
- Produces:
  - `interface SaleRow { id: string; receiptNo: string; lines: SaleLine[]; totalCentavos: number; payment: object; recordedAt: string; businessDay: string; userId: string; voidedAt: string | null; voidReason: string | null }`
  - `applyEvent` now handles `sale.created` (insert the sale, subtract `pieces * qty` per line from stock), `sale.voided` (set voidedAt and voidReason and add the stock back, only if the sale exists and is not already voided) and `settings.changed`.

- [ ] **Step 1: Write the failing tests**

```ts
// stock 10, sale of 3 pieces: stock.pieces === 7; sale.businessDay === businessDay(event.occurredAt)
// old_sale_keeps_its_unit_price: sell at 800, then product.saved with price 900; the stored sale line still has unitPriceCentavos 800 (review focus 2)
// voiding_twice_restores_stock_once: sell 3 of 10, void twice; stock.pieces === 10, not 13 (review focus 3)
// voiding_unknown_sale_is_ignored: no sale row, no stock change, no error
// selling 5 with stock 2: stock.pieces === -3, isMismatch(row) === true, availablePieces(row) === 0
// a Pack of 20 line with qty 2 subtracts 40 pieces
```

- [ ] **Step 2: Run `npx vitest run src/db/sales.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** the new cases in `applyEvent`.
- [ ] **Step 4: Run `npx vitest run src/db`.** Expected: all PASS.
- [ ] **Step 5: Commit** with message `sales, voids, settings`.

### Task 7: Commands

**Files:**

- Create: src/commands/errors.ts, src/commands/index.ts
- Test: src/commands/commands.test.ts

**Interfaces:**

- Consumes: `recordEvent`, `StockRow`, `can`, `Role`, `businessDay`, `receiptNumber`, `newId`, `ensureDevice`.
- Produces:
  - `class PermissionError extends Error`; `class InsufficientStockError extends Error { productId: string; available: number }`
  - `interface Ctx { db: StoreDb; user: { id: string; role: Role } }`
  - `interface ProductInput { productId?: string; name: string; brand?: string; category?: string; barcodes: string[]; sellOptions: SellOption[]; costCentavos: number | null; reorderLevel: number; ageRestricted: boolean; active: boolean; photoId: string | null }`
  - `interface CartLine { productId: string; optionId: string; qty: number }`
  - `saveProduct(ctx: Ctx, input: ProductInput): Promise<string>` (returns productId; needs `product.add`; changing any sell-option price or the cost of an existing product also needs `product.price`)
  - `receiveStock(ctx: Ctx, productId: string, pieces: number): Promise<void>`
  - `adjustStock(ctx: Ctx, productId: string, countedPieces: number, reason: 'count' | 'damaged' | 'expired' | 'other'): Promise<void>` (records the difference as `deltaPieces`; nothing recorded when the difference is 0)
  - `checkout(ctx: Ctx, args: { requestId: string; lines: CartLine[]; payment: { method: 'cash'; tenderedCentavos: number } | { method: 'online'; wallet: 'gcash' | 'maya' | 'other'; reference: string } }): Promise<{ saleId: string; receiptNo: string; changeCentavos: number }>`
  - `voidSale(ctx: Ctx, saleId: string, reason: string): Promise<void>`
  - `setAllowSellAtZero(ctx: Ctx, value: boolean): Promise<void>` and `getAllowSellAtZero(db: StoreDb): Promise<boolean>` (true when never set)
- `checkout` reads each line's name, label, pieces and price from the saved product, never from the screen. It uses `requestId` as the event ID, so repeating it returns the first result.

- [ ] **Step 1: Write the failing tests**

```ts
// cashier checkout of a ₱75.00 item paid with tendered 10000 returns changeCentavos 2500
// cashier voidSale rejects with PermissionError; owner voidSale succeeds
// cashier saveProduct for a NEW product succeeds; for an existing product with a changed price rejects with PermissionError
// with the setting off and qty 5 against stock 2: rejects with InsufficientStockError, available === 2, no sale row
// with the setting on (default) and qty 5 against stock 2: sale recorded, stock.pieces === -3
// checkout_twice_same_request_creates_one_sale: two calls with the same requestId return the same saleId and sales.count() === 1 (review focus 1)
// receipt numbers for two sales on one business day end with -0001 and -0002 and start with the device code
// online payment with an empty reference rejects; cash tendered below the total rejects
// adjustStock to the current count records no event
```

- [ ] **Step 2: Run `npx vitest run src/commands`.** Expected: FAIL.
- [ ] **Step 3: Implement** the commands. The receipt sequence is the number of sales this device recorded on today's business day, plus 1, read inside the same transaction.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `commands with permissions`.

### Task 8: Photo shrinking and storage

**Files:**

- Create: src/media/photo.ts
- Test: src/media/photo.test.ts

**Interfaces:**

- Consumes: `StoreDb`, `newId`.
- Produces:
  - `fitWithin(width: number, height: number, longestSide?: number): { width: number; height: number }` (default 640, never enlarges)
  - `shrinkPhoto(file: Blob): Promise<Blob>` (JPEG, quality 0.7, longest side 640, drawn on a canvas)
  - `savePhoto(db: StoreDb, blob: Blob): Promise<{ id: string; bytes: number }>` (stores in the `photos` table)

- [ ] **Step 1: Write the failing tests**

```ts
expect(fitWithin(4032, 3024)).toEqual({ width: 640, height: 480 })
expect(fitWithin(3024, 4032)).toEqual({ width: 480, height: 640 })
expect(fitWithin(500, 400)).toEqual({ width: 500, height: 400 })
// savePhoto returns an id, bytes equal to blob.size, and the row can be read back
```

- [ ] **Step 2: Run `npx vitest run src/media`.** Expected: FAIL.
- [ ] **Step 3: Implement** the three functions. The canvas part is checked on a real device in Task 14, because jsdom has no canvas.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `photo shrink and store`.

### Task 9: Products screen

**Files:**

- Create: src/ui/ProductsScreen.tsx, src/ui/ProductForm.tsx
- Modify: src/i18n/en.ts
- Test: src/ui/ProductsScreen.test.tsx

**Interfaces:**

- Consumes: `saveProduct`, `Ctx`, `shrinkPhoto`, `savePhoto`, `can`, `formatPeso`, `pesosToCentavos`, `useLiveQuery` from dexie-react-hooks.
- Produces: `<ProductsScreen ctx={ctx} />`. Form fields: name, brand, category, barcode (typed for now, scanning is a later plan), sell options (label, pieces, price; at least one), cost per piece, reorder level, an 18+ checkbox, a photo input (`accept='image/*' capture='environment'`) that shows `Photo saved (74 KB)` style feedback after saving.

- [ ] **Step 1: Write the failing tests**

```tsx
// owner adds 'Coke 1.5L' with one option 'Bottle' 1 piece ₱75: the list shows 'Coke 1.5L' and '₱75.00'
// saving with an empty name shows the t('product.nameRequired') message and records no event
// pack-breaking: two options 'Stick' (1, ₱8) and 'Pack of 20' (20, ₱150) are saved on one product
// cashier editing an existing product sees the price and cost inputs disabled; a new product's inputs are enabled
```

- [ ] **Step 2: Run `npx vitest run src/ui/ProductsScreen.test.tsx`.** Expected: FAIL.
- [ ] **Step 3: Implement** the screen and form with large touch targets, using only labels from en.ts.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `products screen`.

### Task 10: Stock screen

**Files:**

- Create: src/ui/StockScreen.tsx
- Test: src/ui/StockScreen.test.tsx

**Interfaces:**

- Consumes: `receiveStock`, `adjustStock`, `availablePieces`, `isMismatch`, `can`, `useLiveQuery`.
- Produces: `<StockScreen ctx={ctx} />` listing each product with available pieces, a `Low stock` badge when available is at or below the reorder level, a `Stock mismatch` badge when the stored pieces are below zero (available shows 0), a Receive form (choose a sell option, enter quantity, pieces = quantity times the option's pieces), and a Count form shown only when `can(role, 'stock.adjust')`.

- [ ] **Step 1: Write the failing tests**

```tsx
// receiving 2 of 'Pack of 20' shows 40 available
// a product at -3 stored pieces shows 0 available and the 'Stock mismatch' badge
// a product with reorderLevel 5 and 4 available shows 'Low stock'
// a cashier does not see the Count form; an owner does and a count of 12 on stock 17 records delta -5
```

- [ ] **Step 2: Run `npx vitest run src/ui/StockScreen.test.tsx`.** Expected: FAIL.
- [ ] **Step 3: Implement** the screen.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `stock screen`.

### Task 11: Sell screen and sales list

**Files:**

- Create: src/ui/SellScreen.tsx, src/ui/SalesList.tsx
- Test: src/ui/SellScreen.test.tsx

**Interfaces:**

- Consumes: `checkout`, `voidSale`, `setAllowSellAtZero`, `getAllowSellAtZero`, `InsufficientStockError`, `newId`, `formatPeso`, `can`.
- Produces: `<SellScreen ctx={ctx} />` with photo tiles (a plain tile with the name when a product has no photo), a search box (case-insensitive on name, brand and barcode), a cart with quantity buttons, a Pay panel (cash with tendered and change, or online with wallet and reference), and an on-screen receipt. A new `requestId = newId()` is created each time the cart goes from empty to non-empty. `<SalesList ctx={ctx} />` shows today's sales; an owner sees a Void button that asks for a reason. The owner also sees the `Allow selling at zero stock` switch here.

- [ ] **Step 1: Write the failing tests**

```tsx
// tapping the 'Coke 1.5L' tile twice shows quantity 2 and a ₱150.00 total
// searching 'coke' hides a 'Sprite' tile
// Pay is disabled while the cart is empty
// double_click_pay_records_one_sale: clicking Pay twice quickly leaves one sale row, and the button is disabled while pending (review focus 1)
// an item flagged 18+ shows a confirm prompt first; no sale exists until it is confirmed
// online payment without a reference shows t('pay.referenceRequired') and records nothing
// with the switch off and too little stock, the screen shows the available count and records nothing
// a cashier does not see Void buttons or the switch; an owner voiding with an empty reason is rejected
```

- [ ] **Step 2: Run `npx vitest run src/ui/SellScreen.test.tsx`.** Expected: FAIL.
- [ ] **Step 3: Implement** the screens. Keep the cart in component state; only `checkout` writes data.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** with message `sell screen and sales list`.

### Task 12: App shell, sync badge, storage safety

**Files:**

- Create: src/ui/Shell.tsx, src/ui/SyncBadge.tsx, src/session.ts, src/db/safeOpen.ts
- Modify: src/App.tsx, src/main.tsx
- Test: src/ui/SyncBadge.test.tsx, src/db/safeOpen.test.ts

**Interfaces:**

- Consumes: `pendingEvents`, `openStoreDb`, the three screens.
- Produces:
  - `openStoreDbSafely(open?: () => StoreDb): Promise<{ ok: true; db: StoreDb } | { ok: false; message: string }>`
  - `requestPersistence(): Promise<boolean>` (calls `navigator.storage.persist()`; false when unsupported)
  - `useSession(): { id: string; role: Role }` in session.ts. Plan 1 returns a fixed Owner with a comment that Plan 2 replaces it with real sign-in.
  - `<SyncBadge db={db} />` showing `Offline` or `Online`, `N waiting to sync`, and `Last synced: never`.
  - `<Shell>` with a left sidebar on iPad widths and bottom tabs on iPhone widths (CSS only): Sell, Products, Stock, Sales.

- [ ] **Step 1: Write the failing tests**

```tsx
// SyncBadge with 2 pending events shows '2 waiting to sync'; with navigator.onLine false it shows 'Offline'
// shows_error_when_db_cannot_open: openStoreDbSafely with an open() that throws returns { ok: false } and the App renders the t('storage.cannotOpen') message, not an empty page (review focus 4)
// requestPersistence returns false when navigator.storage is undefined
// when persistence is refused the Shell shows the t('storage.notPersistent') banner
```

- [ ] **Step 2: Run `npx vitest run src/ui/SyncBadge.test.tsx src/db/safeOpen.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** the shell, badge and safe open, and wire them into App and main.
- [ ] **Step 4: Run `npx vitest run`.** Expected: the whole suite PASSES.
- [ ] **Step 5: Commit** with message `shell, sync badge, storage safety`.

### Task 13: Installable and offline

**Files:**

- Modify: vite.config.ts, index.html
- Create: public/icon-192.png, public/icon-512.png, public/apple-touch-icon.png (180 px), scripts/check-pwa.mjs
- Modify: package.json (script `check:pwa`)

**Interfaces:**

- Produces: a PWA manifest (`name` 'Kasari Store', `short_name` 'Kasari', `display` 'standalone', icons 192 and 512, `lang` 'en') and a service worker that precaches the whole app. `registerType` is `'prompt'`, with a small banner that says an update is ready, so the app never reloads in the middle of a sale. `check:pwa` exits non-zero when the checks below fail.

- [ ] **Step 1: Write `scripts/check-pwa.mjs`** (the failing check): after a build, assert that dist contains `manifest.webmanifest` with `display === 'standalone'` and two icons, a service worker file, and a precache list that includes `index.html`.
- [ ] **Step 2: Run `npm run build && npm run check:pwa`.** Expected: FAIL (no manifest yet).
- [ ] **Step 3: Configure `vite-plugin-pwa`**, add the icons and the apple-touch-icon link tags and the `apple-mobile-web-app-capable` meta tag.
- [ ] **Step 4: Run `npm run build && npm run check:pwa`.** Expected: exits 0.
- [ ] **Step 5: Offline check on the desktop.** Run `npm run preview`, open it in Chrome, load once, switch DevTools to Offline, reload. Expected: the app still opens and a sale can be recorded.
- [ ] **Step 6: Commit** with message `installable offline app`.

### Task 14: Real-device check on iPhone 11 and iPad

This task needs the owner. A free host for the built files must be chosen first, and no account is created until the owner confirms. Camera and install checks use the deployed HTTPS address, not the VS Code dev server.

- [ ] **Step 1: Checkpoint with the owner.** Name two or three free static hosts, verify each one's current free limits and HTTPS support from its own pages, and recommend one. Wait for the owner's OK before creating any account.
- [ ] **Step 2: Deploy `dist`** to the chosen host and note the web address in README.md.
- [ ] **Step 3: Install on the iPhone 11.** In Safari open the address, Share, Add to Home Screen, then open it from the Home Screen icon.
- [ ] **Step 4: Go offline (airplane mode) and run the full flow:** add a product with a camera photo, receive 20 pieces, sell 2, sell 30 with the zero-stock setting on, check the mismatch badge, turn the setting off and try again, void a sale. Expected: everything works; the photo feedback shows 100 KB or less; the sync badge shows `Offline` and the waiting count grows.
- [ ] **Step 5: Repeat steps 3 and 4 on the iPad**, checking both layouts (sidebar on iPad, tabs on iPhone).
- [ ] **Step 6: Close and reopen the app three times** and check the data is still there. Note whether persistence was granted.
- [ ] **Step 7: Record the results** in README.md under `Device check`, then run `git tag v0.1.0` and commit.

## Later plans

Each is written after the previous one ships.

| Plan | Phase              | Adds                                                                                                                        |
| ---- | ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| 2    | Sync and accounts  | Neon database, server function, sign-in and roles, push and pull of events, Needs Attention list, cloud backup              |
| 3    | Utang, cash, load  | Utang ledger (Owner accounts only), GCash and Maya fee charts, cash-in/out, load, withdrawals log, family use, drawer count |
| 4    | Today dashboard    | Owner phone summary with sync status per device                                                                             |
| 5    | Barcode and lookup | Barcode scanning, Open Food Facts lookup, Gemini photo suggestions                                                          |
| 6    | Assistant          | Gemini chat with read-only tools, owner only                                                                                |
| 7    | Hardening          | Export and restore, install guide, Filipino and Bisaya labels, performance checks                                           |
