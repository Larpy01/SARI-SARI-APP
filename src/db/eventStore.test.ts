import { newId } from '../domain/ids'
import { appendEvent, ensureDevice, pendingEvents } from './eventStore'
import { openStoreDb, type StoreDb } from './schema'

let db: StoreDb

beforeEach(() => {
  db = openStoreDb('test-' + newId())
})

afterEach(() => db.close())

const received = (pieces: number) => ({
  type: 'stock.received' as const,
  payload: { productId: 'p', pieces },
  userId: 'u1',
})

describe('appendEvent', () => {
  it('numbers events per device and keeps one device id', async () => {
    const a = await appendEvent(db, received(5))
    const b = await appendEvent(db, received(1))
    expect([a.deviceSeq, b.deviceSeq]).toEqual([1, 2])
    expect(a.deviceId).toBe(b.deviceId)
    expect(a.syncState).toBe('pending')
    expect((await pendingEvents(db)).length).toBe(2)
  })

  it('stores a repeated id once and returns the first event', async () => {
    const c1 = await appendEvent(db, { id: 'fixed', ...received(2) })
    const c2 = await appendEvent(db, { id: 'fixed', ...received(2) })
    expect(c2.deviceSeq).toBe(c1.deviceSeq)
    expect(await db.events.count()).toBe(1)
  })

  it('rejects an invalid payload and stores nothing', async () => {
    await expect(appendEvent(db, received(0))).rejects.toThrow()
    expect(await db.events.count()).toBe(0)
  })
})

describe('ensureDevice', () => {
  it('gives a stable id and a 4 character hex code', async () => {
    const first = await ensureDevice(db)
    const second = await ensureDevice(db)
    expect(first.deviceCode).toMatch(/^[0-9A-F]{4}$/)
    expect(second).toEqual(first)
  })
})
