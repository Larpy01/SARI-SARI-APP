import type { PulledEvent } from '../api/types'
import { newId } from '../domain/ids'
import { productPayload, salePayload } from '../test/fixtures'
import { rebuildProjections } from './projections'
import { recordEvent } from './record'
import { openStoreDb, type StoreDb } from './schema'
import { applyPulled, markPushed, pullCursor } from './syncModel'

let db: StoreDb
beforeEach(() => {
  db = openStoreDb('test-' + newId())
})
afterEach(() => db.close())

const mine = { userId: 'u1' }
const theirs = (
  serverSeq: number,
  type: PulledEvent['type'],
  payload: unknown,
  occurredAt = '2026-12-28T01:00:00.000Z',
  id = `other-${serverSeq}`,
): PulledEvent => ({
  id,
  deviceId: 'other',
  userId: 'u2',
  deviceSeq: serverSeq,
  type,
  payload,
  occurredAt,
  serverSeq,
})
const echo = async (id: string, serverSeq: number): Promise<PulledEvent> => {
  const { syncState: _, ...e } = (await db.events.get(id))!
  return { ...e, serverSeq }
}
const stockOf = async () => (await db.stock.get('p1'))?.pieces
const price = async () => (await db.products.get('p1'))?.sellOptions[0].priceCentavos
const priced = (priceCentavos: number) =>
  productPayload({ sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos }] })

describe('applying pulled events', () => {
  it('adds another device’s sale and moves the cursor', async () => {
    await applyPulled(db, [
      theirs(1, 'stock.received', { productId: 'p1', pieces: 10 }),
      theirs(2, 'sale.created', salePayload({ qty: 3 })),
    ])
    expect(await stockOf()).toBe(7)
    expect(await db.sales.count()).toBe(1)
    expect(await pullCursor(db)).toBe(2)
  })

  it('applies your own event coming back only once', async () => {
    const e = await recordEvent(db, { type: 'sale.created', payload: salePayload(), ...mine })
    await applyPulled(db, [await echo(e.id, 5)])
    expect(await stockOf()).toBe(-1)
    expect(await db.movements.count()).toBe(1)
    expect(await db.events.get(e.id)).toMatchObject({ syncState: 'confirmed', serverSeq: 5 })
  })

  it('keeps your unsent product edit over an older one', async () => {
    await recordEvent(db, { type: 'product.saved', payload: priced(900), ...mine })
    await applyPulled(db, [theirs(1, 'product.saved', priced(100))])
    expect(await price()).toBe(900)
  })

  it('lets the higher number win once both are confirmed', async () => {
    const e = await recordEvent(db, { type: 'product.saved', payload: priced(900), ...mine })
    await markPushed(db, [{ id: e.id, status: 'accepted', serverSeq: 2 }])
    await applyPulled(db, [theirs(1, 'product.saved', priced(100)), await echo(e.id, 2)])
    expect(await price()).toBe(900)
  })

  it('lets the lower number decide between two voids', async () => {
    await applyPulled(db, [theirs(1, 'sale.created', salePayload({ qty: 2 }))])
    await recordEvent(db, {
      type: 'sale.voided',
      payload: { saleId: 's1', reason: 'mine', returned: true },
      ...mine,
    })
    await applyPulled(db, [
      theirs(2, 'sale.voided', { saleId: 's1', reason: 'theirs', returned: false }),
    ])
    expect(await stockOf()).toBe(-2)
    expect(await db.sales.get('s1')).toMatchObject({ voidReason: 'theirs', voidReturned: false })
  })

  it('does not subtract a sale dated before a local count', async () => {
    await recordEvent(db, {
      type: 'stock.counted',
      payload: { productId: 'p1', countedPieces: 8, reason: 'count' },
      ...mine,
    })
    await applyPulled(db, [theirs(1, 'sale.created', salePayload(), '2020-01-01T00:00:00.000Z')])
    expect(await stockOf()).toBe(8)
  })

  it('leaves the cursor alone when applying fails', async () => {
    const bad = theirs(2, 'sale.created', {})
    await expect(
      applyPulled(db, [theirs(1, 'stock.received', { productId: 'p1', pieces: 1 }), bad]),
    ).rejects.toThrow()
    expect(await pullCursor(db)).toBe(0)
    expect(await db.events.count()).toBe(0)
  })
})

describe('an unsent edit held for another user', () => {
  it('gives way to a newer price from the server, also after a rebuild', async () => {
    await recordEvent(db, { type: 'product.saved', payload: priced(1500), userId: 'ana' })
    await applyPulled(db, [theirs(1, 'product.saved', priced(2500), '2099-01-01T00:00:00.000Z')])
    expect(await price()).toBe(2500)
    await rebuildProjections(db)
    expect(await price()).toBe(2500)
  })
})

describe('marking pushed events', () => {
  it('removes every trace of a refused sale and price change', async () => {
    await applyPulled(db, [
      theirs(1, 'product.saved', priced(100)),
      theirs(2, 'stock.received', { productId: 'p1', pieces: 10 }),
    ])
    const sale = await recordEvent(db, { type: 'sale.created', payload: salePayload(), ...mine })
    const edit = await recordEvent(db, { type: 'product.saved', payload: priced(5), ...mine })
    await markPushed(db, [
      { id: sale.id, status: 'rejected', reason: 'invalid' },
      { id: edit.id, status: 'rejected', reason: 'forbidden_price' },
    ])
    expect(await db.sales.count()).toBe(0)
    expect(await stockOf()).toBe(10)
    expect(await price()).toBe(100)
    expect(await db.events.get(edit.id)).toMatchObject({
      syncState: 'rejected',
      rejectReason: 'forbidden_price',
    })
    expect(await pullCursor(db)).toBe(2)
    await rebuildProjections(db)
    expect(await stockOf()).toBe(10)
  })
})

it('keeps pulling past a record type it does not know', async () => {
  await applyPulled(db, [
    theirs(1, 'future.thing' as PulledEvent['type'], {}),
    theirs(2, 'product.saved', productPayload()),
  ])
  expect(await pullCursor(db)).toBe(2)
  expect(await db.products.count()).toBe(1)
})
