import { createTestDb } from '../test/pgliteDb'
import type { AuthUser } from './auth'
import type { Db } from './db'
import { pullEvents, pushEvents, type PushResult } from './sync'

let db: Db
let close: () => Promise<void>
let reset: () => Promise<void>
let owner: { user: AuthUser; deviceId: string }
let cashier: { user: AuthUser; deviceId: string }
let seq = 0

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(async () => {
  await reset()
  const person = async (username: string, role: 'owner' | 'cashier', deviceId: string) => {
    const [row] = await db.query(
      `insert into users (username, display_name, password_hash, role)
       values ($1::text, $1::text, 'x', $2) returning id`,
      [username, role],
    )
    await db.query(`insert into devices (id, name) values ($1, $1)`, [deviceId])
    return { user: { id: String(row.id), username, displayName: username, role }, deviceId }
  }
  owner = await person('maria', 'owner', 'd1')
  cashier = await person('ana', 'cashier', 'd2')
})

const event = (
  by: typeof owner,
  type: string,
  payload: unknown,
  extra: Record<string, unknown> = {},
) => ({
  id: `e${++seq}`,
  deviceId: by.deviceId,
  userId: by.user.id,
  deviceSeq: seq,
  type,
  payload,
  occurredAt: '2026-12-28T01:00:00.000Z',
  ...extra,
})

const product = (price = 100, over: Record<string, unknown> = {}) => ({
  productId: 'p',
  name: 'Coke',
  barcodes: [],
  sellOptions: [{ id: 'o', label: 'Piece', pieces: 1, priceCentavos: price }],
  costCentavos: 50,
  reorderLevel: 0,
  ageRestricted: false,
  active: true,
  photoId: null,
  ...over,
})
const received = { productId: 'p', pieces: 5 }
const sale = (qty = 1) => ({
  saleId: `s${++seq}`,
  receiptNo: 'A-1',
  lines: [
    {
      productId: 'p',
      optionId: 'o',
      name: 'Coke',
      label: 'Piece',
      pieces: 1,
      qty,
      unitPriceCentavos: 100,
    },
  ],
  totalCentavos: qty * 100,
  payment: { method: 'cash' },
})
const counted = { productId: 'p', countedPieces: 3, reason: 'count' }

const push = (by: typeof owner, events: unknown[], deviceTime = new Date().toISOString()) =>
  pushEvents(db, by, { deviceTime, events })
const statuses = (results: PushResult[]) => results.map((r) => r.reason ?? r.status)
const stored = async () => (await db.query(`select count(*)::int as n from events`))[0].n

describe('pushEvents', () => {
  it('stores events numbered in device order and reports them in sent order', async () => {
    const a = event(owner, 'product.saved', product())
    const b = event(owner, 'stock.received', received)
    const c = event(owner, 'sale.created', sale())
    const { results } = await push(owner, [c, a, b])
    expect(results.map((r) => r.id)).toEqual([c.id, a.id, b.id])
    expect(statuses(results)).toEqual(['accepted', 'accepted', 'accepted'])
    expect(results.map((r) => r.serverSeq)).toEqual([3, 1, 2])

    const again = await push(owner, [c, a, b])
    expect(statuses(again.results)).toEqual(['duplicate', 'duplicate', 'duplicate'])
    expect(again.results.map((r) => r.serverSeq)).toEqual([3, 1, 2])
    expect(await stored()).toBe(3)
  })

  it('stores one copy of an event sent twice in one request', async () => {
    const a = event(owner, 'stock.received', received)
    const { results } = await push(owner, [a, a])
    expect(statuses(results)).toEqual(['accepted', 'duplicate'])
    expect(results[1].serverSeq).toBe(results[0].serverSeq)
  })

  it('refuses a bad event without blocking the others', async () => {
    const bad = [
      event(owner, 'stock.received', { productId: 'p' }),
      event(owner, 'stock.received', { productId: 'p', pieces: 9_999_999_999 }),
      event(owner, 'sale.created', {
        ...sale(),
        lines: [{ ...sale().lines[0], pieces: 1_000_000, qty: 1_000_000 }],
        totalCentavos: 100_000_000,
      }),
      event(owner, 'product.saved', product(100, { name: 'a\u0000b' })),
      event(owner, 'product.saved', product(100, { name: 'a\ud800' })),
      event(owner, 'stock.received', received, { occurredAt: '+275760-01-01T00:00:00.000Z' }),
      { nonsense: true },
    ]
    const good = event(owner, 'stock.received', received)
    const { results } = await push(owner, [...bad, good])
    expect(statuses(results)).toEqual([...bad.map(() => 'invalid'), 'accepted'])
    expect(await stored()).toBe(1)
  })

  it('refuses more than 50 events', async () => {
    const many = Array.from({ length: 51 }, () => event(owner, 'stock.received', received))
    await expect(push(owner, many)).rejects.toMatchObject({ status: 400 })
    expect(await stored()).toBe(0)
  })

  it('refuses another user’s or device’s events', async () => {
    const { results } = await push(owner, [
      event(cashier, 'stock.received', received, { deviceId: 'd1' }),
      event(owner, 'stock.received', received, { deviceId: 'd2' }),
    ])
    expect(statuses(results)).toEqual(['user_mismatch', 'device_mismatch'])
  })

  it('holds a cashier to the cashier permissions', async () => {
    const { results } = await push(cashier, [
      event(cashier, 'sale.created', sale()),
      event(cashier, 'stock.received', received),
      event(cashier, 'sale.voided', { saleId: 's', reason: 'x', returned: true }),
      event(cashier, 'stock.adjusted', { productId: 'p', deltaPieces: 1, reason: 'other' }),
      event(cashier, 'stock.counted', counted),
      event(cashier, 'settings.changed', { key: 'allowSellAtZero', value: false }),
    ])
    expect(statuses(results)).toEqual([
      'accepted',
      'accepted',
      'forbidden',
      'forbidden',
      'forbidden',
      'forbidden',
    ])
  })

  it('refuses a count dated far ahead, but not a sale', async () => {
    const later = new Date(Date.now() + 60 * 60_000).toISOString()
    const { results } = await push(owner, [
      event(owner, 'stock.counted', counted, { occurredAt: later }),
      event(owner, 'sale.created', sale(), { occurredAt: later }),
    ])
    expect(statuses(results)).toEqual(['clock_ahead', 'accepted'])
  })

  it('lets a cashier edit a product only while the money stays the same', async () => {
    await push(owner, [event(owner, 'product.saved', product(100))])
    const { results } = await push(cashier, [
      event(cashier, 'product.saved', product(100, { name: 'Coke 1L' })),
      event(cashier, 'product.saved', product(120)),
      event(cashier, 'product.saved', product(100, { costCentavos: 10 })),
      event(cashier, 'product.saved', product(900, { productId: 'new' })),
      event(cashier, 'product.saved', product(900, { productId: 'new', name: 'N' })),
      event(cashier, 'product.saved', product(950, { productId: 'new' })),
    ])
    expect(statuses(results)).toEqual([
      'accepted',
      'forbidden_price',
      'forbidden_price',
      'accepted',
      'accepted',
      'forbidden_price',
    ])
    const changed = await push(owner, [event(owner, 'product.saved', product(200))])
    expect(statuses(changed.results)).toEqual(['accepted'])
  })

  it('still calls a retried edit a duplicate after the owner changes the price', async () => {
    const edit = event(cashier, 'product.saved', product(100))
    await push(cashier, [edit])
    await push(owner, [event(owner, 'product.saved', product(200))])
    const { results } = await push(cashier, [edit])
    expect(results[0]).toMatchObject({ status: 'duplicate', serverSeq: 1 })
  })

  it('takes the advisory lock first, and writes nothing for an empty push', async () => {
    const spy = vi.spyOn(db, 'batch')
    expect((await push(owner, [])).results).toEqual([])
    expect(spy).not.toHaveBeenCalled()
    await push(owner, [event(owner, 'stock.received', received)])
    expect(spy.mock.calls[0][0][0].text).toContain('pg_advisory_xact_lock(7002)')
    spy.mockRestore()
  })

  it('reports how far the device clock is off', async () => {
    const ahead = await push(owner, [], new Date(Date.now() + 120_000).toISOString())
    expect(ahead.clockSkewMs).toBeGreaterThan(110_000)
    expect(ahead.clockSkewMs).toBeLessThan(130_000)
    expect((await push(owner, [], 'garbage')).clockSkewMs).toBeNull()
  })
})

describe('pullEvents', () => {
  const five = () =>
    push(
      owner,
      Array.from({ length: 5 }, () => event(owner, 'stock.received', received)),
    )

  it('returns events in order, in the form the app stores them', async () => {
    await five()
    const page = await pullEvents(db, 0, 100)
    expect(page.events.map((e) => e.serverSeq)).toEqual([1, 2, 3, 4, 5])
    expect(page.hasMore).toBe(false)
    expect(page.events[0]).toMatchObject({
      deviceId: 'd1',
      userId: owner.user.id,
      type: 'stock.received',
      payload: received,
      // exactly the text a device writes, because devices compare these as text
      occurredAt: '2026-12-28T01:00:00.000Z',
    })
  })

  it('pages without gaps or repeats', async () => {
    await five()
    const first = await pullEvents(db, 0, 2)
    expect([first.events.map((e) => e.serverSeq), first.hasMore]).toEqual([[1, 2], true])
    const rest = await pullEvents(db, 2, 100)
    expect(rest.events.map((e) => e.serverSeq)).toEqual([3, 4, 5])
    expect(await pullEvents(db, 5, 100)).toEqual({ events: [], hasMore: false })
  })

  it('checks after and clamps limit', async () => {
    await five()
    await expect(pullEvents(db, -1, 10)).rejects.toMatchObject({ status: 400 })
    await expect(pullEvents(db, 1.5, 10)).rejects.toMatchObject({ status: 400 })
    expect((await pullEvents(db, 0, 0)).events).toHaveLength(1)
    expect((await pullEvents(db, 0, 1000)).events).toHaveLength(5)
  })
})

describe('price check gaps', () => {
  it('holds back a cashier edit when the price changes while it is being saved', async () => {
    await push(owner, [event(owner, 'product.saved', product(100))])
    const real = db.batch.bind(db)
    const spy = vi.spyOn(db, 'batch').mockImplementationOnce(async (statements) => {
      await push(owner, [event(owner, 'product.saved', product(200))])
      return real(statements)
    })
    const rename = event(cashier, 'product.saved', product(100, { name: 'Coke 1L' }))
    const sold = event(cashier, 'sale.created', sale())
    const { results } = await push(cashier, [rename, sold])
    spy.mockRestore()
    expect(statuses(results)).toEqual(['forbidden_price', 'accepted'])
    expect(statuses((await push(cashier, [rename])).results)).toEqual(['forbidden_price'])
  })

  it('counts a change of pieces per option as a price change', async () => {
    const pack = (pieces: number) =>
      product(100, { sellOptions: [{ id: 'o', label: 'Pack', pieces, priceCentavos: 100 }] })
    await push(owner, [event(owner, 'product.saved', pack(12))])
    const { results } = await push(cashier, [event(cashier, 'product.saved', pack(1))])
    expect(statuses(results)).toEqual(['forbidden_price'])
  })
})
