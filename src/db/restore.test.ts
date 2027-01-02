import { Blob as NodeBlob } from 'node:buffer'
import { productPayload, salePayload } from '../test/fixtures'
import { newId } from '../domain/ids'
import { buildBackup, readBackup, restoreBackup, planRestore, startFresh } from './maintenance'
import { ensureDevice } from './eventStore'
import { recordEvent } from './record'
import { openStoreDb, type StoreDb } from './schema'

let db: StoreDb
const opened: StoreDb[] = []

/** A device that has already done "Start fresh", as every syncing device has. */
async function device(): Promise<StoreDb> {
  const d = openStoreDb('test-' + newId())
  opened.push(d)
  await startFresh(d)
  return d
}

beforeEach(async () => {
  db = await device()
})
afterEach(() => opened.splice(0).forEach((d) => d.close()))

async function trade(d: StoreDb) {
  const save = { type: 'product.saved', userId: 'u1' } as const
  await recordEvent(d, { ...save, payload: productPayload({ photoId: 'ph1' }) })
  await recordEvent(d, {
    type: 'stock.received',
    userId: 'u1',
    payload: { productId: 'p1', pieces: 10 },
  })
  await recordEvent(d, { type: 'sale.created', userId: 'u1', payload: salePayload({ qty: 2 }) })
  await d.photos.put({
    id: 'ph1',
    blob: new NodeBlob(['jpg']) as Blob,
    bytes: 3,
    createdAt: '2027-01-01',
  })
}

const restore = async (d: StoreDb, text: string) => restoreBackup(d, readBackup(text))
const pieces = async (d: StoreDb) => (await d.stock.get('p1'))?.pieces

it('brings back products, stock, sales and photos after a reset', async () => {
  await trade(db)
  const text = await buildBackup(db)
  await startFresh(db)

  expect(await planRestore(db, readBackup(text))).toMatchObject({ added: 3, unsent: 3 })
  await restore(db, text)

  expect((await db.products.get('p1'))?.name).toBe('Coke 1.5L')
  expect(await pieces(db)).toBe(8)
  expect(await db.sales.count()).toBe(1)
  expect(await db.photos.get('ph1')).toBeDefined()
  expect(await db.events.where('syncState').equals('pending').count()).toBe(3)
})

it('adds nothing the second time', async () => {
  await trade(db)
  const text = await buildBackup(db)
  expect(await restore(db, text)).toEqual({ added: 0 })
  expect(await pieces(db)).toBe(8)
})

it('lets a replacement device send what the old one never sent', async () => {
  await trade(db)
  await db.events.toCollection().first((e) => {
    return db.events.update(e!.id, { syncState: 'confirmed', serverSeq: 1 })
  })
  const text = await buildBackup(db)
  const other = await device()
  await restore(other, text)

  const { deviceId } = await ensureDevice(other)
  const events = await other.events.orderBy('deviceSeq').toArray()
  const pending = events.filter((e) => e.syncState === 'pending')
  expect(pending.map((e) => e.deviceId)).toEqual([deviceId, deviceId])
  expect(events.find((e) => e.syncState === 'confirmed')?.deviceId).not.toBe(deviceId)
  expect(await pieces(other)).toBe(8)
})

it('keeps a newer unsent edit on top of an older one from the file', async () => {
  const save = (price: number) =>
    recordEvent(db, {
      type: 'product.saved',
      userId: 'u1',
      payload: productPayload({ name: `at ${price}` }),
    })
  await save(1)
  const text = await buildBackup(db)
  await startFresh(db)
  await save(2)
  await restore(db, text)

  expect((await db.products.get('p1'))?.name).toBe('at 2')
  const order = await db.events.orderBy('deviceSeq').toArray()
  expect(order.map((e) => (e.payload as { name: string }).name)).toEqual(['at 1', 'at 2'])
})

it.each([
  ['not a backup', 'unreadable'],
  ['{"events":[]}', 'unreadable'],
])('refuses %s', (text, reason) => {
  expect(() => readBackup(text)).toThrow(reason)
})

it('refuses a backup of the test data from before syncing', async () => {
  await trade(db)
  await db.meta.delete('freshAt')
  const text = await buildBackup(db)
  expect(() => readBackup(text)).toThrow('test_data')
})

it('refuses the whole file when one record is damaged', async () => {
  await trade(db)
  const file = JSON.parse(await buildBackup(db))
  const sale = file.events.find((e: { type: string }) => e.type === 'sale.created')
  sale.payload.totalCentavos = 1
  expect(() => readBackup(JSON.stringify(file))).toThrow('unreadable')
})

it('will not mix a backup into a device that still holds test data', async () => {
  await trade(db)
  const text = await buildBackup(db)
  const old = openStoreDb('test-' + newId())
  opened.push(old)
  await recordEvent(old, { type: 'sale.created', userId: 'u1', payload: salePayload() })
  await expect(restore(old, text)).rejects.toThrow('needs_fresh')
  expect(await old.events.count()).toBe(1)
})

it('restores a backup that holds a record type this copy does not know', async () => {
  await trade(db)
  const file = JSON.parse(await buildBackup(db))
  file.events.push({ ...file.events[0], id: 'newer', type: 'future.thing', payload: {} })
  const other = await device()
  expect(await restore(other, JSON.stringify(file))).toEqual({ added: 4 })
  expect(await pieces(other)).toBe(8)
})
