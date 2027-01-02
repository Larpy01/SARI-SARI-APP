import {
  parsePayload,
  payloadSchemas,
  type ProductSavedPayload,
  type SaleCreatedPayload,
  type StoreEvent,
} from '../domain/events'
import { businessDay } from '../domain/time'
import type { StockRow, StoreDb } from './schema'
import { applyMoneyEvent, applySaleMoney, reverseSaleMoney } from './money'
import { addMovement, applyCount } from './stock'
import { storeTables } from './tables'

export type { ProductRow, SaleRow, StockRow } from './schema'

/** Stock below zero means the count is wrong and needs a recount. */
export const isMismatch = (r: StockRow): boolean => r.pieces < 0

/** What can be sold now: never shows a negative number. */
export const availablePieces = (r: StockRow | undefined): number => Math.max(0, r?.pieces ?? 0)

/** What an edit replaces: one product, setting or customer. Other events add up instead. */
export function editTarget(e: StoreEvent): string | null {
  if (e.type === 'product.saved') return `p:${(e.payload as { productId: string }).productId}`
  if (e.type === 'settings.changed') return `s:${(e.payload as { key: string }).key}`
  if (e.type === 'fees.changed') return `f:${(e.payload as { wallet: string }).wallet}`
  if (e.type === 'load.settings') return 'load'
  if (e.type === 'customer.saved') return `c:${(e.payload as { customerId: string }).customerId}`
  return null
}

/**
 * Confirmed events by server order first, then pending events by device order.
 * A pending edit that is older than a confirmed one is left out: it may wait days for its
 * user to sign in, and must not bring an old price back meanwhile.
 */
export function orderEvents(events: StoreEvent[]): StoreEvent[] {
  const confirmed = events
    .filter((e) => e.syncState === 'confirmed')
    .sort((a, b) => (a.serverSeq ?? 0) - (b.serverSeq ?? 0))
  const newest = new Map<string, string>()
  for (const e of confirmed) {
    const target = editTarget(e)
    if (target && e.occurredAt > (newest.get(target) ?? '')) newest.set(target, e.occurredAt)
  }
  const pending = events
    .filter((e) => e.syncState === 'pending')
    .filter((e) => e.occurredAt >= (newest.get(editTarget(e) ?? '') ?? ''))
    .sort((a, b) => a.deviceSeq - b.deviceSeq)
  return [...confirmed, ...pending]
}

/** Updates the local tables for one event. Call inside a transaction on all tables. */
export async function applyEvent(db: StoreDb, e: StoreEvent): Promise<void> {
  // A newer version of the app may record things this one does not know. They are kept as
  // events and left out of the tables, so that syncing carries on. A damaged record of a
  // known type still stops the run.
  if (!Object.hasOwn(payloadSchemas, e.type)) return
  const payload = parsePayload(e.type, e.payload)
  const move = (productId: string, delta: number, line = 0) =>
    addMovement(db, { eventId: e.id, line, productId, delta, at: e.occurredAt })
  switch (e.type) {
    case 'product.saved':
      await db.products.put({ ...(payload as ProductSavedPayload), updatedAt: e.occurredAt })
      break
    case 'stock.received': {
      const p = payload as { productId: string; pieces: number }
      await move(p.productId, p.pieces)
      break
    }
    case 'stock.adjusted': {
      const p = payload as { productId: string; deltaPieces: number }
      await move(p.productId, p.deltaPieces)
      break
    }
    case 'stock.counted': {
      const p = payload as { productId: string; countedPieces: number }
      await applyCount(db, { eventId: e.id, ...p, at: e.occurredAt })
      break
    }
    case 'sale.created': {
      const p = payload as SaleCreatedPayload
      if (await db.sales.get(p.saleId)) break // the same sale is never applied twice
      await db.sales.put({
        id: p.saleId,
        receiptNo: p.receiptNo,
        lines: p.lines,
        totalCentavos: p.totalCentavos,
        payment: p.payment,
        recordedAt: e.occurredAt,
        businessDay: businessDay(e.occurredAt),
        userId: e.userId,
        voidedAt: null,
        voidReason: null,
      })
      for (const [i, line] of p.lines.entries())
        await move(line.productId, -(line.pieces * line.qty), i)
      await applySaleMoney(db, e, p)
      break
    }
    case 'sale.voided': {
      const p = payload as { saleId: string; reason: string; returned: boolean }
      const sale = await db.sales.get(p.saleId)
      if (!sale || sale.voidedAt) break // unknown or already voided: nothing to do
      await db.sales.put({
        ...sale,
        voidedAt: e.occurredAt,
        voidReason: p.reason,
        voidReturned: p.returned,
      })
      // The money goes back whether or not the items did.
      await reverseSaleMoney(db, e, p.saleId)
      if (!p.returned) break
      for (const [i, line] of sale.lines.entries())
        await move(line.productId, line.pieces * line.qty, i)
      break
    }
    case 'settings.changed': {
      const p = payload as { key: string; value: boolean }
      await db.settings.put({ key: p.key, value: p.value })
      break
    }
    default:
      await applyMoneyEvent(db, e, payload)
  }
}

/** Throws the tables away and replays every event. Proves the tables can always be rebuilt. */
export async function rebuildProjections(db: StoreDb): Promise<void> {
  await db.transaction('rw', [db.events, ...storeTables(db)], async () => {
    await Promise.all(storeTables(db).map((table) => table.clear()))
    for (const e of orderEvents(await db.events.toArray())) await applyEvent(db, e)
  })
}
