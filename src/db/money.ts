import type { SaleCreatedPayload, StoreEvent } from '../domain/events'
import type { Account, MoneyRow, StoreDb } from './schema'

// The same rules as the server's money tables (server/migrations/004_money_tables.sql).

export type { Account } from './schema'

type Change = { account: Account; delta: number } | { customerId: string; delta: number }

/** Writes one event's rows. Keyed by event and line, so applying it again changes nothing. */
async function addRows(db: StoreDb, e: StoreEvent, changes: Change[], saleId?: string) {
  for (const [line, change] of changes.entries()) {
    const row = { eventId: e.id, line, at: e.occurredAt, ...(saleId ? { saleId } : {}) }
    if ('account' in change) await db.money.put({ ...row, ...change })
    else await db.utang.put({ ...row, ...change })
  }
}

export async function applySaleMoney(db: StoreDb, e: StoreEvent, sale: SaleCreatedPayload) {
  const p = sale.payment
  const delta = sale.totalCentavos
  let change: Change | null = null
  if (p.method === 'cash') change = { account: 'drawer', delta }
  else if (p.method === 'utang') change = { customerId: p.customerId, delta }
  else if (p.wallet !== 'other') change = { account: p.wallet, delta }
  if (change) await addRows(db, e, [change], sale.saleId)
}

/** Takes back what a sale put in. Call only for the first void of a sale. */
export async function reverseSaleMoney(db: StoreDb, e: StoreEvent, saleId: string) {
  const back = <T extends { saleId?: string; isVoid?: boolean; delta: number }>(row: T) => ({
    ...row,
    eventId: e.id,
    at: e.occurredAt,
    delta: -row.delta,
    isVoid: true,
  })
  for (const row of await db.money.where('saleId').equals(saleId).toArray())
    if (!row.isVoid) await db.money.put(back(row))
  for (const row of await db.utang.where('saleId').equals(saleId).toArray())
    if (!row.isVoid) await db.utang.put(back(row))
}

/** The money records other than sales and voids. */
export async function applyMoneyEvent(db: StoreDb, e: StoreEvent, payload: unknown) {
  // The payload was already checked against this event type.
  const p = payload as unknown
  switch (e.type) {
    case 'money.counted': {
      const { account, countedCentavos } = p as { account: Account; countedCentavos: number }
      const now = await db.counts.get(account)
      const older =
        now && (e.occurredAt < now.at || (e.occurredAt === now.at && e.id < now.countId))
      if (!older) await db.counts.put({ account, countedCentavos, at: e.occurredAt, countId: e.id })
      break
    }
    case 'cash.withdrawn': {
      const { amountCentavos } = p as { amountCentavos: number }
      await addRows(db, e, [{ account: 'drawer', delta: -amountCentavos }])
      break
    }
    case 'cash.entry': {
      const c = p as {
        direction: 'in' | 'out'
        wallet: 'gcash' | 'maya' | 'other'
        amountCentavos: number
        feeCentavos: number
      }
      const sign = c.direction === 'in' ? 1 : -1
      // The fee is paid in cash, so it goes into the drawer in both directions.
      const changes: Change[] = [
        { account: 'drawer', delta: sign * c.amountCentavos + c.feeCentavos },
      ]
      if (c.wallet !== 'other') changes.push({ account: c.wallet, delta: -sign * c.amountCentavos })
      await addRows(db, e, changes)
      break
    }
    case 'load.sale': {
      const s = p as { faceCentavos: number; priceCentavos: number }
      await addRows(db, e, [
        { account: 'drawer', delta: s.priceCentavos },
        { account: 'load', delta: -s.faceCentavos },
      ])
      break
    }
    case 'load.topup': {
      const u = p as {
        faceCentavos: number
        paidCentavos: number
        paidFrom: 'drawer' | 'gcash' | 'maya' | 'outside'
      }
      const changes: Change[] = [{ account: 'load', delta: u.faceCentavos }]
      if (u.paidFrom !== 'outside') changes.push({ account: u.paidFrom, delta: -u.paidCentavos })
      await addRows(db, e, changes)
      break
    }
    case 'utang.payment': {
      const u = p as {
        customerId: string
        amountCentavos: number
        via: 'cash' | 'gcash' | 'maya'
      }
      await addRows(db, e, [
        { customerId: u.customerId, delta: -u.amountCentavos },
        { account: u.via === 'cash' ? 'drawer' : u.via, delta: u.amountCentavos },
      ])
      break
    }
    case 'fees.changed': {
      const { wallet, rows } = p as { wallet: string; rows: unknown }
      await db.settings.put({ key: `fees:${wallet}`, value: rows })
      break
    }
    case 'load.settings': {
      const { discountPercent } = p as { discountPercent: number }
      await db.settings.put({ key: 'loadDiscount', value: discountPercent })
      break
    }
    case 'customer.saved': {
      const { customerId, name, phone, creditLimitCentavos, active } = p as {
        customerId: string
        name: string
        phone?: string
        creditLimitCentavos: number | null
        active: boolean
      }
      await db.customers.put({ customerId, name, phone, creditLimitCentavos, active })
      break
    }
  }
}

const total = (rows: { delta: number }[]) => rows.reduce((sum, r) => sum + r.delta, 0)

/** The latest count plus everything that happened after it. */
export async function balanceOf(db: StoreDb, account: Account): Promise<number> {
  const count = await db.counts.get(account)
  const rows: MoneyRow[] = await db.money.where('account').equals(account).toArray()
  if (!count) return total(rows)
  return count.countedCentavos + total(rows.filter((r) => r.at > count.at))
}

export async function utangOf(db: StoreDb, customerId: string): Promise<number> {
  return total(await db.utang.where('customerId').equals(customerId).toArray())
}

export interface CountCheck {
  id: string
  countedCentavos: number
  at: string
  /** What the records said should be there. Null for the first count, which only sets the start. */
  expectedCentavos: number | null
}

/**
 * The newest counts of an account, each beside what was expected at that moment. All are
 * shown, so that counting again cannot hide a shortage.
 */
export async function recentCounts(
  db: StoreDb,
  account: Account,
  limit = 5,
): Promise<CountCheck[]> {
  const counts = (await db.events.toArray())
    .filter(
      (e) =>
        e.type === 'money.counted' &&
        e.syncState !== 'rejected' &&
        (e.payload as { account: Account }).account === account,
    )
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id))
  const rows = await db.money.where('account').equals(account).toArray()
  const counted = (e: StoreEvent) => (e.payload as { countedCentavos: number }).countedCentavos
  return counts
    .map((e, i) => {
      const before = counts[i - 1]
      const between = rows.filter((r) => r.at > before?.occurredAt && r.at <= e.occurredAt)
      return {
        id: e.id,
        countedCentavos: counted(e),
        at: e.occurredAt,
        expectedCentavos: before ? counted(before) + total(between) : null,
      }
    })
    .slice(-limit)
    .reverse()
}
