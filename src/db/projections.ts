import {
  parsePayload,
  type ProductSavedPayload,
  type SaleCreatedPayload,
  type StoreEvent,
} from '../domain/events'
import { businessDay } from '../domain/time'
import type { StockRow, StoreDb } from './schema'

export type { ProductRow, SaleRow, StockRow } from './schema'

/** Stock below zero means the count is wrong and needs a recount. */
export const isMismatch = (r: StockRow): boolean => r.pieces < 0

/** What can be sold now: never shows a negative number. */
export const availablePieces = (r: StockRow | undefined): number => Math.max(0, r?.pieces ?? 0)

/** Confirmed events by server order first, then pending events by device order. */
export function orderEvents(events: StoreEvent[]): StoreEvent[] {
  const confirmed = events
    .filter((e) => e.syncState === 'confirmed')
    .sort((a, b) => (a.serverSeq ?? 0) - (b.serverSeq ?? 0))
  const pending = events
    .filter((e) => e.syncState === 'pending')
    .sort((a, b) => a.deviceSeq - b.deviceSeq)
  return [...confirmed, ...pending]
}

async function addStock(db: StoreDb, productId: string, delta: number): Promise<void> {
  const row = (await db.stock.get(productId)) ?? { productId, pieces: 0 }
  await db.stock.put({ productId, pieces: row.pieces + delta })
}

/** Updates the local tables for one event. Call inside a transaction on all tables. */
export async function applyEvent(db: StoreDb, e: StoreEvent): Promise<void> {
  const payload = parsePayload(e.type, e.payload)
  switch (e.type) {
    case 'product.saved':
      await db.products.put({ ...(payload as ProductSavedPayload), updatedAt: e.occurredAt })
      break
    case 'stock.received': {
      const p = payload as { productId: string; pieces: number }
      await addStock(db, p.productId, p.pieces)
      break
    }
    case 'stock.adjusted': {
      const p = payload as { productId: string; deltaPieces: number }
      await addStock(db, p.productId, p.deltaPieces)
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
      for (const line of p.lines) await addStock(db, line.productId, -(line.pieces * line.qty))
      break
    }
    case 'sale.voided': {
      const p = payload as { saleId: string; reason: string }
      const sale = await db.sales.get(p.saleId)
      if (!sale || sale.voidedAt) break // unknown or already voided: nothing to do
      await db.sales.put({ ...sale, voidedAt: e.occurredAt, voidReason: p.reason })
      for (const line of sale.lines) await addStock(db, line.productId, line.pieces * line.qty)
      break
    }
    case 'settings.changed': {
      const p = payload as { key: string; value: boolean }
      await db.settings.put({ key: p.key, value: p.value })
      break
    }
  }
}

/** Throws the tables away and replays every event. Proves the tables can always be rebuilt. */
export async function rebuildProjections(db: StoreDb): Promise<void> {
  await db.transaction(
    'rw',
    [db.events, db.products, db.stock, db.sales, db.settings],
    async () => {
      await Promise.all([
        db.products.clear(),
        db.stock.clear(),
        db.sales.clear(),
        db.settings.clear(),
      ])
      for (const e of orderEvents(await db.events.toArray())) await applyEvent(db, e)
    },
  )
}
