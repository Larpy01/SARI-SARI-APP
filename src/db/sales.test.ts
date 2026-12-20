import { businessDay } from '../domain/time'
import { newId } from '../domain/ids'
import { productPayload, salePayload } from '../test/fixtures'
import { availablePieces, isMismatch } from './projections'
import { recordEvent } from './record'
import { openStoreDb, type StoreDb } from './schema'

let db: StoreDb
const user = { userId: 'u1' }

beforeEach(async () => {
  db = openStoreDb('test-' + newId())
  await recordEvent(db, { type: 'product.saved', payload: productPayload(), ...user })
  await recordEvent(db, {
    type: 'stock.received',
    payload: { productId: 'p1', pieces: 10 },
    ...user,
  })
})

afterEach(() => db.close())

const sell = (o: Parameters<typeof salePayload>[0] = {}) =>
  recordEvent(db, { type: 'sale.created', payload: salePayload(o), ...user })

const voidSale = (saleId = 's1') =>
  recordEvent(db, { type: 'sale.voided', payload: { saleId, reason: 'wrong item' }, ...user })

describe('sales', () => {
  it('records the sale and subtracts the pieces', async () => {
    const event = await sell({ qty: 3 })
    expect((await db.stock.get('p1'))?.pieces).toBe(7)
    expect((await db.sales.get('s1'))?.businessDay).toBe(businessDay(event.occurredAt))
  })

  it('old_sale_keeps_its_unit_price (review focus 2)', async () => {
    await sell({ unitPriceCentavos: 800 })
    await recordEvent(db, {
      type: 'product.saved',
      payload: productPayload({
        sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 900 }],
      }),
      ...user,
    })
    expect((await db.sales.get('s1'))?.lines[0].unitPriceCentavos).toBe(800)
  })

  it('subtracts whole packs as pieces', async () => {
    await sell({ qty: 2, pieces: 20 })
    expect((await db.stock.get('p1'))?.pieces).toBe(10 - 40)
  })

  it('ignores a second sale.created for the same sale id', async () => {
    await sell({ qty: 3 })
    await sell({ qty: 3 })
    expect((await db.stock.get('p1'))?.pieces).toBe(7)
    expect(await db.sales.count()).toBe(1)
  })

  it('goes below zero when selling more than the count, and flags it', async () => {
    await recordEvent(db, {
      type: 'stock.adjusted',
      payload: { productId: 'p1', deltaPieces: -8, reason: 'count' },
      ...user,
    })
    await sell({ qty: 5 })
    const row = await db.stock.get('p1')
    expect(row?.pieces).toBe(-3)
    expect(isMismatch(row!)).toBe(true)
    expect(availablePieces(row)).toBe(0)
  })
})

describe('voids', () => {
  it('voiding_twice_restores_stock_once (review focus 3)', async () => {
    await sell({ qty: 3 })
    await voidSale()
    await voidSale()
    expect((await db.stock.get('p1'))?.pieces).toBe(10)
    const sale = await db.sales.get('s1')
    expect(sale?.voidedAt).not.toBeNull()
    expect(sale?.voidReason).toBe('wrong item')
  })

  it('voiding_unknown_sale_is_ignored', async () => {
    await expect(voidSale('nope')).resolves.toBeDefined()
    expect(await db.sales.count()).toBe(0)
    expect((await db.stock.get('p1'))?.pieces).toBe(10)
  })
})

describe('settings', () => {
  it('stores the sell-at-zero setting', async () => {
    await recordEvent(db, {
      type: 'settings.changed',
      payload: { key: 'allowSellAtZero', value: false },
      ...user,
    })
    expect((await db.settings.get('allowSellAtZero'))?.value).toBe(false)
  })
})
