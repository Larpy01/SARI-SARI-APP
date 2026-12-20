import { newId } from '../domain/ids'
import type { StoreEvent } from '../domain/events'
import { productPayload } from '../test/fixtures'
import { orderEvents, rebuildProjections } from './projections'
import { recordEvent } from './record'
import { openStoreDb, type StoreDb } from './schema'

let db: StoreDb
const user = { userId: 'u1' }

beforeEach(() => {
  db = openStoreDb('test-' + newId())
})

afterEach(() => db.close())

const snapshot = async () => ({
  products: await db.products.orderBy('productId').toArray(),
  stock: await db.stock.orderBy('productId').toArray(),
  sales: await db.sales.orderBy('id').toArray(),
  settings: await db.settings.orderBy('key').toArray(),
})

describe('catalog and stock projections', () => {
  it('creates a product row and updates it on a second save', async () => {
    await recordEvent(db, { type: 'product.saved', payload: productPayload(), ...user })
    await recordEvent(db, {
      type: 'product.saved',
      payload: productPayload({ name: 'Coke 1.5L Zero' }),
      ...user,
    })
    expect(await db.products.count()).toBe(1)
    expect((await db.products.get('p1'))?.name).toBe('Coke 1.5L Zero')
  })

  it('adds received stock and applies adjustments', async () => {
    await recordEvent(db, {
      type: 'stock.received',
      payload: { productId: 'p1', pieces: 20 },
      ...user,
    })
    await recordEvent(db, {
      type: 'stock.adjusted',
      payload: { productId: 'p1', deltaPieces: -3, reason: 'damaged' },
      ...user,
    })
    expect((await db.stock.get('p1'))?.pieces).toBe(17)
  })

  it('rebuilding from events gives the same tables as recording them', async () => {
    await recordEvent(db, { type: 'product.saved', payload: productPayload(), ...user })
    await recordEvent(db, {
      type: 'product.saved',
      payload: productPayload({ productId: 'p2', name: 'Sprite' }),
      ...user,
    })
    await recordEvent(db, {
      type: 'stock.received',
      payload: { productId: 'p1', pieces: 20 },
      ...user,
    })
    await recordEvent(db, {
      type: 'stock.received',
      payload: { productId: 'p2', pieces: 6 },
      ...user,
    })
    await recordEvent(db, {
      type: 'stock.adjusted',
      payload: { productId: 'p1', deltaPieces: -2, reason: 'expired' },
      ...user,
    })
    await recordEvent(db, {
      type: 'product.saved',
      payload: productPayload({ name: 'Coke' }),
      ...user,
    })
    const before = await snapshot()
    await rebuildProjections(db)
    expect(await snapshot()).toEqual(before)
  })

  it('recording the same event id twice applies it once', async () => {
    const input = {
      id: 'e1',
      type: 'stock.received' as const,
      payload: { productId: 'p1', pieces: 5 },
      ...user,
    }
    await recordEvent(db, input)
    await recordEvent(db, input)
    expect((await db.stock.get('p1'))?.pieces).toBe(5)
  })
})

describe('orderEvents', () => {
  it('puts confirmed events (by server order) before pending ones (by device order)', () => {
    const base = {
      id: 'x',
      deviceId: 'd',
      userId: 'u',
      type: 'stock.received',
      payload: {},
      occurredAt: '',
    } as const
    const pending1: StoreEvent = { ...base, id: 'a', deviceSeq: 1, syncState: 'pending' }
    const confirmed9: StoreEvent = {
      ...base,
      id: 'b',
      deviceSeq: 5,
      syncState: 'confirmed',
      serverSeq: 9,
    }
    const confirmed3: StoreEvent = {
      ...base,
      id: 'c',
      deviceSeq: 6,
      syncState: 'confirmed',
      serverSeq: 3,
    }
    expect(orderEvents([pending1, confirmed9, confirmed3]).map((e) => e.id)).toEqual([
      'c',
      'b',
      'a',
    ])
  })
})
