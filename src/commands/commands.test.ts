import { newId } from '../domain/ids'
import type { ProductInput } from './index'
import {
  adjustStock,
  checkout,
  getAllowSellAtZero,
  receiveStock,
  saveProduct,
  setAllowSellAtZero,
  voidSale,
  type Ctx,
} from './index'
import { InsufficientStockError, PermissionError } from './errors'
import { rebuildProjections } from '../db/projections'
import { recordEvent } from '../db/record'
import { openStoreDb, type StoreDb } from '../db/schema'

let db: StoreDb
let owner: Ctx
let cashier: Ctx

const coke: ProductInput = {
  productId: 'p1',
  name: 'Coke 1.5L',
  barcodes: [],
  sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 7500 }],
  costCentavos: 6000,
  reorderLevel: 0,
  ageRestricted: false,
  active: true,
  photoId: null,
}

const line = (qty: number) => ({ productId: 'p1', optionId: 'o1', qty })
const cash = (tenderedCentavos: number) => ({ method: 'cash' as const, tenderedCentavos })

beforeEach(async () => {
  db = openStoreDb('test-' + newId())
  owner = { db, user: { id: 'owner1', role: 'owner' } }
  cashier = { db, user: { id: 'cash1', role: 'cashier' } }
  await saveProduct(owner, coke)
  await receiveStock(owner, 'p1', 10)
})

afterEach(() => db.close())

describe('checkout', () => {
  it('returns change for a cash sale', async () => {
    const result = await checkout(cashier, {
      requestId: newId(),
      lines: [line(1)],
      payment: cash(10000),
    })
    expect(result.changeCentavos).toBe(2500)
    expect((await db.stock.get('p1'))?.pieces).toBe(9)
  })

  it('uses the saved price, never a price from the screen', async () => {
    await checkout(cashier, { requestId: newId(), lines: [line(2)], payment: cash(20000) })
    const sale = (await db.sales.toArray())[0]
    expect(sale.totalCentavos).toBe(15000)
    expect(sale.lines[0].name).toBe('Coke 1.5L')
  })

  it('checkout_twice_same_request_creates_one_sale (review focus 1)', async () => {
    const requestId = newId()
    const first = await checkout(cashier, { requestId, lines: [line(1)], payment: cash(10000) })
    const second = await checkout(cashier, { requestId, lines: [line(1)], payment: cash(10000) })
    expect(second.saleId).toBe(first.saleId)
    expect(await db.sales.count()).toBe(1)
    expect((await db.stock.get('p1'))?.pieces).toBe(9)
  })

  it('numbers receipts per device and day', async () => {
    const a = await checkout(cashier, { requestId: newId(), lines: [line(1)], payment: cash(7500) })
    const b = await checkout(cashier, { requestId: newId(), lines: [line(1)], payment: cash(7500) })
    expect(a.receiptNo).toMatch(/^[0-9A-F]{4}-\d{8}-0001$/)
    expect(b.receiptNo).toMatch(/^[0-9A-F]{4}-\d{8}-0002$/)
    expect(b.receiptNo.slice(0, 4)).toBe(a.receiptNo.slice(0, 4))
  })

  it('rejects an online payment with no reference', async () => {
    const payment = { method: 'online' as const, wallet: 'gcash' as const, reference: '  ' }
    await expect(
      checkout(cashier, { requestId: newId(), lines: [line(1)], payment }),
    ).rejects.toThrow()
    expect(await db.sales.count()).toBe(0)
  })

  it('accepts an online payment with a reference', async () => {
    const payment = { method: 'online' as const, wallet: 'gcash' as const, reference: 'GC123' }
    const result = await checkout(cashier, { requestId: newId(), lines: [line(1)], payment })
    expect(result.changeCentavos).toBe(0)
  })

  it('rejects cash below the total', async () => {
    await expect(
      checkout(cashier, { requestId: newId(), lines: [line(1)], payment: cash(7000) }),
    ).rejects.toThrow()
    expect(await db.sales.count()).toBe(0)
  })

  it('rejects an empty cart and an unknown product', async () => {
    await expect(
      checkout(cashier, { requestId: newId(), lines: [], payment: cash(0) }),
    ).rejects.toThrow()
    const bad = { productId: 'nope', optionId: 'o1', qty: 1 }
    await expect(
      checkout(cashier, { requestId: newId(), lines: [bad], payment: cash(9999) }),
    ).rejects.toThrow()
  })
})

describe('selling at zero stock', () => {
  beforeEach(() => adjustStock(owner, 'p1', 2, 'count'))

  it('is allowed by default and leaves a negative count', async () => {
    expect(await getAllowSellAtZero(db)).toBe(true)
    await checkout(cashier, { requestId: newId(), lines: [line(5)], payment: cash(37500) })
    expect((await db.stock.get('p1'))?.pieces).toBe(-3)
  })

  it('is refused when the owner turns the setting off', async () => {
    await setAllowSellAtZero(owner, false)
    const attempt = checkout(cashier, {
      requestId: newId(),
      lines: [line(5)],
      payment: cash(37500),
    })
    await expect(attempt).rejects.toBeInstanceOf(InsufficientStockError)
    await expect(attempt).rejects.toMatchObject({ productId: 'p1', available: 2 })
    expect(await db.sales.count()).toBe(0)
  })

  it('lets only the owner change the setting', async () => {
    await expect(setAllowSellAtZero(cashier, false)).rejects.toBeInstanceOf(PermissionError)
  })
})

describe('permissions', () => {
  it('lets only the owner void a sale', async () => {
    const { saleId } = await checkout(cashier, {
      requestId: newId(),
      lines: [line(1)],
      payment: cash(7500),
    })
    await expect(voidSale(cashier, saleId, 'oops', true)).rejects.toBeInstanceOf(PermissionError)
    await voidSale(owner, saleId, 'oops', true)
    expect((await db.sales.get(saleId))?.voidedAt).not.toBeNull()
    expect((await db.stock.get('p1'))?.pieces).toBe(10)
  })

  it('requires a reason to void', async () => {
    const { saleId } = await checkout(cashier, {
      requestId: newId(),
      lines: [line(1)],
      payment: cash(7500),
    })
    await expect(voidSale(owner, saleId, '   ', true)).rejects.toThrow()
  })

  it('lets a cashier add a product and rename one, but not change a price', async () => {
    const fanta: ProductInput = { ...coke, productId: undefined, name: 'Fanta' }
    await expect(saveProduct(cashier, fanta)).resolves.toEqual(expect.any(String))
    await expect(saveProduct(cashier, { ...coke, name: 'Coke Regular' })).resolves.toBe('p1')
    const pricier = {
      ...coke,
      sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 8000 }],
    }
    await expect(saveProduct(cashier, pricier)).rejects.toBeInstanceOf(PermissionError)
    await expect(saveProduct(cashier, { ...coke, costCentavos: 100 })).rejects.toBeInstanceOf(
      PermissionError,
    )
    await expect(saveProduct(owner, pricier)).resolves.toBe('p1')
  })
})

describe('adjustStock', () => {
  it('records the difference from the counted number', async () => {
    await adjustStock(owner, 'p1', 7, 'count')
    expect((await db.stock.get('p1'))?.pieces).toBe(7)
  })

  it('records a count even when it matches, for other devices', async () => {
    const before = await db.events.count()
    await adjustStock(owner, 'p1', 10, 'count')
    expect(await db.events.count()).toBe(before + 1)
  })

  it('is owner only', async () => {
    await expect(adjustStock(cashier, 'p1', 7, 'count')).rejects.toBeInstanceOf(PermissionError)
  })
})

describe('voiding and returned items', () => {
  const sell = async () =>
    (await checkout(cashier, { requestId: newId(), lines: [line(3)], payment: cash(30000) })).saleId
  const pieces = async () => (await db.stock.get('p1'))?.pieces

  it('adds the items back when they were returned', async () => {
    const saleId = await sell()
    await voidSale(owner, saleId, 'returned', true)
    expect(await pieces()).toBe(10)
    expect((await db.sales.get(saleId))?.voidReturned).toBe(true)
  })

  it('leaves stock alone when they were not returned', async () => {
    const saleId = await sell()
    await voidSale(owner, saleId, 'spoiled', false)
    expect(await pieces()).toBe(7)
    const sale = await db.sales.get(saleId)
    expect(sale?.voidedAt).not.toBeNull()
    expect(sale?.voidReturned).toBe(false)
    await rebuildProjections(db)
    expect(await pieces()).toBe(7)
  })

  it('treats an older void with no answer as returned', async () => {
    const saleId = await sell()
    await recordEvent(db, {
      type: 'sale.voided',
      payload: { saleId, reason: 'old' },
      userId: 'owner1',
    })
    expect(await pieces()).toBe(10)
    expect((await db.sales.get(saleId))?.voidReturned).toBe(true)
  })
})
