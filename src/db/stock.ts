import type { MovementRow, StockRow, StoreDb } from './schema'

// The same rules as the server's store tables (server/migrations/003_store_tables.sql).

const rowFor = async (db: StoreDb, productId: string): Promise<StockRow> =>
  (await db.stock.get(productId)) ?? { productId, pieces: 0 }

/** Records one movement once. A movement from before the latest count is already part of it. */
export async function addMovement(db: StoreDb, movement: MovementRow): Promise<void> {
  if (await db.movements.get([movement.eventId, movement.line])) return
  await db.movements.add(movement)
  const row = await rowFor(db, movement.productId)
  const counted = row.countedAt !== undefined && movement.at <= row.countedAt
  await db.stock.put({ ...row, pieces: row.pieces + (counted ? 0 : movement.delta) })
}

/** Sets stock from a count, unless a newer count was already applied. */
export async function applyCount(
  db: StoreDb,
  count: { eventId: string; productId: string; countedPieces: number; at: string },
): Promise<void> {
  const row = await rowFor(db, count.productId)
  if (row.countedAt !== undefined) {
    const newer =
      count.at > row.countedAt ||
      (count.at === row.countedAt && count.eventId > (row.countId ?? ''))
    if (!newer) return
  }
  const later = await db.movements
    .where('productId')
    .equals(count.productId)
    .filter((m) => m.at > count.at)
    .toArray()
  await db.stock.put({
    productId: count.productId,
    pieces: later.reduce((sum, m) => sum + m.delta, count.countedPieces),
    countedAt: count.at,
    countId: count.eventId,
  })
}
