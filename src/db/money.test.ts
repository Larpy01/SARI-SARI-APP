import type { StoreEventType } from '../domain/events'
import { newId } from '../domain/ids'
import { permissionsFor } from '../domain/eventRules'
import { can } from '../domain/permissions'
import { salePayload } from '../test/fixtures'
import { balanceOf, utangOf, type Account } from './money'
import { rebuildProjections } from './projections'
import { recordEvent } from './record'
import { openStoreDb, type StoreDb } from './schema'
import { applyPulled } from './syncModel'

let db: StoreDb
beforeEach(() => {
  db = openStoreDb('test-' + newId())
})
afterEach(() => db.close())

const record = (type: StoreEventType, payload: unknown) =>
  recordEvent(db, { type, payload, userId: 'u1' })
const count = (account: Account, countedCentavos: number) =>
  record('money.counted', { account, countedCentavos })
const cashSale = (saleId = newId()) => record('sale.created', salePayload({ saleId }))
const cashEntry = (direction: 'in' | 'out', amountCentavos: number, feeCentavos: number) =>
  record('cash.entry', {
    entryId: newId(),
    direction,
    wallet: 'gcash',
    amountCentavos,
    feeCentavos,
    reference: 'R1',
  })
const withdraw = (amountCentavos: number) =>
  record('cash.withdrawn', { entryId: newId(), who: 'Ben', amountCentavos, reason: 'allowance' })
const voidSale = (saleId: string) =>
  record('sale.voided', { saleId, reason: 'wrong', returned: true })

it('explains the drawer line by line', async () => {
  await count('drawer', 100_000)
  await cashSale()
  await cashEntry('in', 50_000, 1_000)
  await cashEntry('out', 100_000, 2_000)
  await withdraw(10_000)
  expect(await balanceOf(db, 'drawer')).toBe(50_500)
  expect(await balanceOf(db, 'gcash')).toBe(50_000)
  await rebuildProjections(db)
  expect(await balanceOf(db, 'drawer')).toBe(50_500)
})

it('takes a voided cash sale out once, even when voided twice', async () => {
  await count('drawer', 100_000)
  await cashSale('s9')
  await voidSale('s9')
  await voidSale('s9')
  expect(await balanceOf(db, 'drawer')).toBe(100_000)
})

it('does not count a record from before the count again', async () => {
  await count('drawer', 100_000)
  await applyPulled(db, [
    {
      id: 'late',
      deviceId: 'other',
      userId: 'u2',
      deviceSeq: 1,
      type: 'sale.created',
      payload: salePayload({ saleId: 'early' }),
      occurredAt: '2020-01-01T00:00:00.000Z',
      serverSeq: 1,
    },
  ])
  expect(await balanceOf(db, 'drawer')).toBe(100_000)
})

it('moves load, wallets and utang', async () => {
  await count('load', 50_000)
  await record('load.sale', {
    entryId: 'l1',
    network: 'Globe',
    faceCentavos: 10_000,
    priceCentavos: 10_500,
    costCentavos: 9_500,
  })
  await record('load.topup', {
    entryId: 'l2',
    faceCentavos: 20_000,
    paidCentavos: 19_000,
    paidFrom: 'gcash',
  })
  expect(await balanceOf(db, 'load')).toBe(60_000)
  expect(await balanceOf(db, 'drawer')).toBe(10_500)
  expect(await balanceOf(db, 'gcash')).toBe(-19_000)

  await record('sale.created', {
    ...salePayload({ saleId: 'u' }),
    payment: { method: 'utang', customerId: 'c1' },
  })
  await record('utang.payment', {
    paymentId: 'p1',
    customerId: 'c1',
    amountCentavos: 5_000,
    via: 'cash',
  })
  expect(await utangOf(db, 'c1')).toBe(2_500)
  expect(await balanceOf(db, 'drawer')).toBe(15_500)
  await voidSale('u')
  expect(await utangOf(db, 'c1')).toBe(-5_000)
})

it('allows a cashier the shop-floor money records only', () => {
  const allowed = (type: StoreEventType, payload: unknown) =>
    permissionsFor(type, payload).every((p) => can('cashier', p))
  expect(allowed('money.counted', { account: 'drawer' })).toBe(true)
  expect(allowed('money.counted', { account: 'gcash' })).toBe(false)
  expect(allowed('cash.withdrawn', {})).toBe(true)
  expect(allowed('utang.payment', {})).toBe(true)
  expect(allowed('load.topup', {})).toBe(false)
  expect(allowed('customer.saved', {})).toBe(false)
  expect(allowed('sale.created', { payment: { method: 'cash' } })).toBe(true)
  expect(allowed('sale.created', { payment: { method: 'utang' } })).toBe(false)
})
