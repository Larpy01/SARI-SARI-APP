import { createTestDb } from '../test/pgliteDb'
import type { Db } from './db'

let db: Db
let close: () => Promise<void>
let reset: () => Promise<void>
let userId: string
let deviceSeq = 0

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(async () => {
  await reset()
  const [user] = await db.query(
    `insert into users (username, display_name, password_hash, role)
     values ('maria', 'Maria', 'x', 'owner') returning id`,
  )
  userId = String(user.id)
  await db.query(`insert into devices (id, name) values ('d1', 'iPhone')`)
})

interface Ev {
  id: string
  type: string
  payload: unknown
  at: string
}
const ev = (id: string, type: string, payload: unknown, at: string): Ev => ({
  id,
  type,
  payload,
  at: `2026-12-28T${at}:00Z`,
})

async function push(...events: Ev[]) {
  for (const e of events)
    await db.query(
      `insert into events (id, device_id, user_id, device_seq, type, payload, occurred_at)
       values ($1, 'd1', $2, $3, $4, $5::jsonb, $6) on conflict (id) do nothing`,
      [e.id, userId, ++deviceSeq, e.type, JSON.stringify(e.payload), e.at],
    )
}

const product = (name: string) => ({
  productId: 'p',
  name,
  barcodes: ['1'],
  sellOptions: [{ id: 'o' }],
  costCentavos: null,
  reorderLevel: 1,
  ageRestricted: false,
  active: true,
  photoId: null,
})
const sale = (id: string, saleId: string, at: string, ...pieces: number[]) =>
  ev(
    id,
    'sale.created',
    { saleId, lines: pieces.map((n) => ({ productId: 'p', pieces: n, qty: 1 })) },
    at,
  )
const count = (id: string, countedPieces: number, at: string) =>
  ev(id, 'stock.counted', { productId: 'p', countedPieces, reason: 'count' }, at)
const voided = (id: string, saleId: string, returned: boolean, at: string) =>
  ev(id, 'sale.voided', { saleId, reason: 'x', returned }, at)
const received = ev('r', 'stock.received', { productId: 'p', pieces: 10 }, '01:00')

const pieces = async () =>
  (await db.query(`select pieces from stock where product_id = 'p'`))[0].pieces

describe('products and stock tables', () => {
  it('keeps the newest product row and who saved it', async () => {
    await push(ev('a', 'product.saved', product('Old'), '00:00'))
    await push(ev('b', 'product.saved', product('New'), '00:01'))
    const rows = await db.query(`select name, barcodes, updated_by from products`)
    expect(rows).toEqual([{ name: 'New', barcodes: ['1'], updated_by: userId }])
  })

  it('does not subtract a sale made before the count but sent after it', async () => {
    await push(received, count('c', 8, '03:00'), sale('s', 'S', '02:00', 2))
    expect(await pieces()).toBe(8)
  })

  it('counts an event sent twice only once', async () => {
    const s = sale('s', 'S', '02:00', 2)
    await push(received, s, s)
    expect(await pieces()).toBe(8)
  })

  it('adds voided items back only when returned, and only for the first void', async () => {
    await push(received, sale('s', 'S', '02:00', 1, 2))
    expect(await pieces()).toBe(7)
    await push(voided('v1', 'S', false, '04:00'), voided('v2', 'S', true, '04:01'))
    expect(await pieces()).toBe(7)
    await push(sale('t', 'T', '05:00', 2))
    await push(voided('v3', 'T', true, '06:00'), voided('v4', 'T', true, '06:01'))
    expect(await pieces()).toBe(7)
  })

  it('adds items returned after a count', async () => {
    await push(received, sale('s', 'S', '02:00', 2), count('c', 8, '03:00'))
    await push(voided('v', 'S', true, '04:00'))
    expect(await pieces()).toBe(10)
  })

  it('ignores a count older than the one already applied', async () => {
    await push(received, count('c', 8, '03:00'), count('old', 99, '02:30'))
    expect(await pieces()).toBe(8)
  })

  it('rebuilds the same tables from the events', async () => {
    await push(ev('a', 'product.saved', product('Coke'), '00:00'), received)
    await push(sale('s', 'S', '02:00', 3), count('c', 6, '03:00'), sale('t', 'T', '04:00', 1))
    const snapshot = async () => [
      await db.query(`select * from products`),
      await db.query(`select * from stock`),
    ]
    const before = await snapshot()
    await db.query(`select rebuild_store_tables()`)
    expect(await snapshot()).toEqual(before)
  })
})

describe('money tables', () => {
  const money = async (account: string) => {
    const [row] = await db.query(
      `select (coalesce(c.counted, 0) + coalesce(sum(m.delta) filter
                (where c.counted_at is null or m.at > c.counted_at), 0))::int as total
         from (select $1::text as account) a
         left join money_counts c on c.account = a.account
         left join money_movements m on m.account = a.account
        group by c.counted, c.counted_at`,
      [account],
    )
    return row.total
  }
  const owed = async () =>
    (await db.query(`select coalesce(sum(delta), 0)::int as total from utang_movements`))[0].total

  const paid = (id: string, saleId: string, at: string, payment: unknown) =>
    ev(id, 'sale.created', { saleId, totalCentavos: 7_500, lines: [], payment }, at)

  const day = () => [
    ev('c0', 'money.counted', { account: 'drawer', countedCentavos: 100_000 }, '02:00'),
    paid('old', 's0', '01:00', { method: 'cash' }), // before the count: part of it
    paid('s1', 's1', '03:00', { method: 'cash' }),
    ev(
      'in',
      'cash.entry',
      { direction: 'in', wallet: 'gcash', amountCentavos: 50_000, feeCentavos: 1_000 },
      '03:10',
    ),
    ev(
      'out',
      'cash.entry',
      { direction: 'out', wallet: 'gcash', amountCentavos: 100_000, feeCentavos: 2_000 },
      '03:20',
    ),
    ev('w', 'cash.withdrawn', { amountCentavos: 10_000 }, '03:30'),
    paid('u', 'su', '03:40', { method: 'utang', customerId: 'c1' }),
    ev('pay', 'utang.payment', { customerId: 'c1', amountCentavos: 5_000, via: 'gcash' }, '03:50'),
  ]

  it('adds up the drawer, wallets and utang, also after a rebuild', async () => {
    await push(...day())
    for (let round = 0; round < 2; round++) {
      expect(await money('drawer')).toBe(50_500)
      expect(await money('gcash')).toBe(55_000)
      expect(await owed()).toBe(2_500)
      await db.query(`select rebuild_store_tables()`)
    }
  })

  it('takes a voided sale back out once', async () => {
    await push(...day(), voided('v1', 's1', false, '04:00'), voided('v2', 's1', true, '04:10'))
    await push(voided('v3', 'su', true, '04:20'))
    expect(await money('drawer')).toBe(43_000)
    expect(await owed()).toBe(-5_000)
  })

  it('moves the load balance and keeps customers', async () => {
    await push(
      ev('lc', 'money.counted', { account: 'load', countedCentavos: 50_000 }, '01:00'),
      ev('l1', 'load.sale', { faceCentavos: 10_000, priceCentavos: 10_500 }, '02:00'),
      ev(
        'l2',
        'load.topup',
        { faceCentavos: 20_000, paidCentavos: 19_000, paidFrom: 'outside' },
        '02:10',
      ),
      ev(
        'cu',
        'customer.saved',
        { customerId: 'c1', name: 'Ben', creditLimitCentavos: null, active: true },
        '02:20',
      ),
    )
    expect(await money('load')).toBe(60_000)
    expect(await money('drawer')).toBe(10_500)
    const [customer] = await db.query(`select name from customers where customer_id = 'c1'`)
    expect(customer.name).toBe('Ben')
  })
})
