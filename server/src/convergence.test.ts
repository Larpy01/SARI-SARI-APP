// Two phones and the real server code: after both have synced they must agree.
import 'fake-indexeddb/auto'
import { createApiClient, type ApiClient } from '../../src/api/client'
import { balanceOf, utangOf } from '../../src/db/money'
import { salePayload } from '../../src/test/fixtures'
import { ensureDevice } from '../../src/db/eventStore'
import { recordEvent } from '../../src/db/record'
import { openStoreDb, type StoreDb } from '../../src/db/schema'
import type { StoreEventType } from '../../src/domain/events'
import { newId } from '../../src/domain/ids'
import { buildBackup, readBackup, restoreBackup } from '../../src/db/maintenance'
import { syncOnce } from '../../src/sync/engine'
import { createTestDb } from '../test/pgliteDb'
import { handleRequest } from './app'
import type { Db } from './db'

interface Phone {
  db: StoreDb
  api: ApiClient
  user: { id: string }
}

let server: Db
let close: () => Promise<void>
let reset: () => Promise<void>
let a: Phone
let b: Phone

beforeAll(async () => {
  ;({ db: server, close, reset } = await createTestDb())
})
afterAll(() => close())

function phone() {
  let token = ''
  const db = openStoreDb('test-' + newId())
  const api = createApiClient({
    getToken: () => token,
    baseUrl: 'https://store.example',
    fetchFn: (input, init) =>
      handleRequest(new Request(input, init), { db: server, setupCode: 'code' }),
  })
  return { db, api, signIn: (t: string) => (token = t) }
}

beforeEach(async () => {
  await reset()
  const first = phone()
  const second = phone()
  const password = 'Correct-horse-7'
  const device = async (p: typeof first) => ({
    deviceId: (await ensureDevice(p.db)).deviceId,
    deviceName: 'phone',
  })
  const owner = await first.api.setup({
    setupCode: 'code',
    username: 'maria',
    displayName: 'Maria',
    password,
    ...(await device(first)),
  })
  first.signIn(owner.token)
  await first.api.createCashier({ username: 'ana', displayName: 'Ana', password })
  const cashier = await second.api.login({
    username: 'ana',
    password,
    ...(await device(second)),
  })
  second.signIn(cashier.token)
  a = { db: first.db, api: first.api, user: owner.user }
  b = { db: second.db, api: second.api, user: cashier.user }
  await sync(a)
  await sync(b)
  await record(a, 'product.saved', product(1500))
  await record(a, 'stock.received', { productId: 'p1', pieces: 1 })
  await sync(a)
  await sync(b)
})
afterEach(() => {
  a.db.close()
  b.db.close()
})

const product = (priceCentavos: number, name = 'Coke') => ({
  productId: 'p1',
  name,
  barcodes: [],
  sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos }],
  costCentavos: 1000,
  reorderLevel: 0,
  ageRestricted: false,
  active: true,
  photoId: null,
})
const sale = (saleId: string) => ({
  saleId,
  receiptNo: saleId,
  lines: [
    {
      productId: 'p1',
      optionId: 'o1',
      name: 'Coke',
      label: 'Bottle',
      pieces: 1,
      qty: 1,
      unitPriceCentavos: 1500,
    },
  ],
  totalCentavos: 1500,
  payment: { method: 'cash' },
})

const record = (p: Phone, type: StoreEventType, payload: unknown) =>
  recordEvent(p.db, { type, payload, userId: p.user.id })
const sync = async (p: Phone) => expect((await syncOnce(p)).status).toBe('ok')
/** Sends and receives on both until each has everything. */
const meet = async () => {
  await sync(a)
  await sync(b)
  await sync(a)
}
const view = async (p: Phone) => ({
  products: (await p.db.products.toArray()).map(({ name, sellOptions }) => [
    name,
    sellOptions[0].priceCentavos,
  ]),
  stock: (await p.db.stock.toArray()).map((s) => s.pieces),
  sales: (await p.db.sales.orderBy('id').toArray()).map((s) => [
    s.id,
    s.voidReason,
    s.voidReturned ?? null,
  ]),
  waiting: await p.db.events.where('syncState').equals('pending').count(),
})
const serverStock = async () => (await server.query(`select pieces from stock`))[0].pieces

it('keeps both sales when two phones sell the last item offline', async () => {
  await record(a, 'sale.created', sale('A-1'))
  await record(b, 'sale.created', sale('B-1'))
  await meet()
  expect(await view(a)).toEqual(await view(b))
  expect((await view(a)).stock).toEqual([-1])
  expect((await view(a)).sales).toHaveLength(2)
  expect(await serverStock()).toBe(-1)
})

it('ends with one version when both edit a product', async () => {
  await record(a, 'product.saved', product(1500, 'Coke 1L'))
  await record(b, 'product.saved', product(1500, 'Coca-Cola'))
  await meet()
  expect(await view(a)).toEqual(await view(b))
  expect((await view(a)).products).toEqual([['Coca-Cola', 1500]])
})

it('keeps the counted number when one sold before the other counted', async () => {
  await record(a, 'stock.received', { productId: 'p1', pieces: 9 })
  await sync(a)
  await sync(b)
  await record(b, 'sale.created', sale('B-1'))
  await new Promise((resolve) => setTimeout(resolve, 5))
  // Only the owner may count.
  await record(a, 'stock.counted', { productId: 'p1', countedPieces: 7, reason: 'count' })
  await meet()
  expect((await view(a)).stock).toEqual([7])
  expect((await view(b)).stock).toEqual([7])
  expect(await serverStock()).toBe(7)
})

it('gives one answer for two different voids of one sale', async () => {
  await record(a, 'sale.created', sale('A-1'))
  await meet()
  await record(a, 'sale.voided', { saleId: 'A-1', reason: 'broken', returned: false })
  await record(b, 'sale.voided', { saleId: 'A-1', reason: 'mistake', returned: true })
  await meet()
  expect(await view(a)).toEqual(await view(b))
  expect((await view(b)).sales).toEqual([['A-1', 'broken', false]])
  expect((await view(b)).stock).toEqual([0])
  expect(await serverStock()).toBe(0)
})

it('leaves no trace of a refused price change', async () => {
  const edit = await record(b, 'product.saved', product(1))
  await meet()
  expect((await view(a)).products).toEqual([['Coke', 1500]])
  expect(await view(a)).toEqual(await view(b))
  expect(await b.db.events.get(edit.id)).toMatchObject({
    syncState: 'rejected',
    rejectReason: 'forbidden_price',
  })
})

it('sends unsent records restored from a lost phone, without doubling what was sent', async () => {
  await record(a, 'stock.received', { productId: 'p1', pieces: 5 })
  const text = await buildBackup(a.db)
  await sync(a) // the backup was taken before this, so its copy still says "not sent"
  await record(a, 'stock.received', { productId: 'p1', pieces: 2 })
  const later = await buildBackup(a.db)

  const replacement = phone()
  const signedIn = await replacement.api.login({
    username: 'maria',
    password: 'Correct-horse-7',
    deviceId: (await ensureDevice(replacement.db)).deviceId,
    deviceName: 'new phone',
  })
  replacement.signIn(signedIn.token)
  const c = { db: replacement.db, api: replacement.api, user: signedIn.user }
  await sync(c)
  await restoreBackup(c.db, readBackup(text))
  await restoreBackup(c.db, readBackup(later))
  await sync(c)
  await sync(b)

  expect((await b.db.stock.get('p1'))?.pieces).toBe(8)
  expect((await c.db.stock.get('p1'))?.pieces).toBe(8)
  expect(await c.db.events.where('syncState').equals('pending').count()).toBe(0)
  c.db.close()
})

it('agrees on the drawer after both phones record money offline', async () => {
  await record(a, 'money.counted', { account: 'drawer', countedCentavos: 100_000 })
  await sync(a)
  await sync(b)
  const withdrawn = (amountCentavos: number) => ({
    entryId: newId(),
    who: 'Ben',
    amountCentavos,
    reason: 'allowance',
  })
  await record(a, 'cash.withdrawn', withdrawn(10_000))
  await record(b, 'cash.withdrawn', withdrawn(5_000))
  await sync(a)
  await sync(b)
  await sync(a)
  expect(await balanceOf(a.db, 'drawer')).toBe(85_000)
  expect(await balanceOf(b.db, 'drawer')).toBe(85_000)
})

it('refuses an utang sale and a wallet count from a cashier', async () => {
  await record(b, 'sale.created', {
    ...salePayload({ saleId: 'credit' }),
    payment: { method: 'utang', customerId: 'c1' },
  })
  await record(b, 'money.counted', { account: 'gcash', countedCentavos: 1 })
  await sync(b)
  const refused = await b.db.events.where('syncState').equals('rejected').toArray()
  expect(refused.map((e) => e.rejectReason)).toEqual(['forbidden', 'forbidden'])
  expect(await utangOf(b.db, 'c1')).toBe(0)
})

it('shares the owner’s fee chart and refuses a cashier’s', async () => {
  const rows = [{ upToCentavos: 100_000, feeCentavos: 500 }]
  await record(a, 'fees.changed', { wallet: 'gcash', rows })
  await record(b, 'load.settings', { discountPercent: 50 })
  await sync(a)
  await sync(b)
  expect((await b.db.settings.get('fees:gcash'))?.value).toEqual(rows)
  const refused = await b.db.events.where('syncState').equals('rejected').toArray()
  expect(refused.map((e) => e.rejectReason)).toEqual(['forbidden'])
  expect(await b.db.settings.get('loadDiscount')).toBeUndefined()
})
