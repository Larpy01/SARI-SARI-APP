import { newId } from '../domain/ids'
import type { StoreEvent, StoreEventType } from '../domain/events'
import { applyEvent, rebuildProjections } from './projections'
import { openStoreDb, type StoreDb } from './schema'

let db: StoreDb
let seq = 0
beforeEach(() => {
  db = openStoreDb('test-' + newId())
  seq = 0
})
afterEach(() => db.close())

async function apply(id: string, type: StoreEventType, payload: unknown, time: string) {
  const event: StoreEvent = {
    id,
    deviceId: 'd',
    userId: 'u',
    deviceSeq: ++seq,
    type,
    payload,
    occurredAt: `2026-12-28T${time}:00.000Z`,
    syncState: 'pending',
  }
  if (!(await db.events.get(id))) await db.events.add(event)
  await db.transaction('rw', db.tables, () => applyEvent(db, event))
}
const received = () => apply('r', 'stock.received', { productId: 'p', pieces: 10 }, '01:00')
const count = (id: string, countedPieces: number, time: string) =>
  apply(id, 'stock.counted', { productId: 'p', countedPieces, reason: 'count' }, time)
const sale = (saleId: string, qty: number, time: string) =>
  apply(
    'sale-' + saleId,
    'sale.created',
    {
      saleId,
      receiptNo: 'A-1',
      lines: [
        {
          productId: 'p',
          optionId: 'o',
          name: 'P',
          label: 'Piece',
          pieces: 1,
          qty,
          unitPriceCentavos: 100,
        },
      ],
      totalCentavos: qty * 100,
      payment: { method: 'cash' },
    },
    time,
  )
const voided = (id: string, saleId: string, returned: boolean, time: string) =>
  apply(id, 'sale.voided', { saleId, reason: 'x', returned }, time)
const pieces = async () => (await db.stock.get('p'))?.pieces

describe('counting stock on the device', () => {
  it('does not subtract a sale from before the count that arrives later', async () => {
    await received()
    await count('c', 8, '03:00')
    await sale('S', 2, '02:00')
    expect(await pieces()).toBe(8)
  })

  it('subtracts a later sale that arrived before the count', async () => {
    await received()
    await sale('S', 1, '04:00')
    await count('c', 8, '03:00')
    expect(await pieces()).toBe(7)
  })

  it('applies an event that comes back only once', async () => {
    await received()
    await received()
    expect(await pieces()).toBe(10)
  })

  it('adds returned items back after a count', async () => {
    await received()
    await sale('S', 2, '02:00')
    await count('c', 8, '03:00')
    await voided('v', 'S', true, '04:00')
    expect(await pieces()).toBe(10)
  })

  it('ignores an older count and rebuilds the same stock', async () => {
    await received()
    await count('c', 8, '03:00')
    await count('old', 99, '02:30')
    await sale('S', 1, '05:00')
    expect(await pieces()).toBe(7)
    await rebuildProjections(db)
    expect(await pieces()).toBe(7)
  })
})
