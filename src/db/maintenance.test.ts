/// <reference types="node" />
import { Blob as NodeBlob } from 'node:buffer'
import { newId } from '../domain/ids'
import { saveSession } from '../session/store'
import { syncOnce } from '../sync/engine'
import { makeFakeApi, ownerSession } from '../test/fakeApi'
import { salePayload } from '../test/fixtures'
import { ensureDevice } from './eventStore'
import { buildBackup, startFresh } from './maintenance'
import { recordEvent } from './record'
import { openStoreDb, type StoreDb } from './schema'

let db: StoreDb
beforeEach(async () => {
  db = openStoreDb('test-' + newId())
  await saveSession(db, ownerSession)
  await recordEvent(db, { type: 'sale.created', payload: salePayload(), userId: 'u-owner' })
  await db.photos.put({
    id: 'ph',
    blob: new NodeBlob(['abc']) as unknown as Blob,
    bytes: 3,
    createdAt: 'x',
  })
})
afterEach(() => db.close())

it('backs up every table and never the sign-in', async () => {
  const text = await buildBackup(db)
  const backup = JSON.parse(text)
  for (const table of ['events', 'stock', 'movements', 'sales'])
    expect(backup[table]).toHaveLength(1)
  expect(backup).toHaveProperty('products')
  expect(backup).toHaveProperty('settings')
  expect(backup.photos).toEqual([{ id: 'ph', bytes: 3, createdAt: 'x', data: 'YWJj' }])
  expect(text).not.toContain(ownerSession.token)
})

it('empties the data, keeps the sign-in and device, and the next sync pulls everything', async () => {
  const device = await ensureDevice(db)
  await db.meta.put({ key: 'pullCursor', value: 9 })
  await startFresh(db)
  for (const table of [db.events, db.stock, db.movements, db.sales, db.photos])
    expect(await table.count()).toBe(0)
  expect(await db.meta.get('session')).toBeDefined()
  expect((await ensureDevice(db)).deviceId).toBe(device.deviceId)
  let asked = -1
  const api = makeFakeApi({
    pullEvents: async (after) => {
      asked = after
      return { events: [], hasMore: false }
    },
  })
  expect((await syncOnce({ db, api, user: { id: 'u-owner' } })).status).toBe('ok')
  expect(asked).toBe(0)
})
