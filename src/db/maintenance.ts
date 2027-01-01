import { toBase64 } from '../media/base64'
import type { StoreDb } from './schema'

/** Everything recorded on this device, as text. Never the sign-in. */
export async function buildBackup(db: StoreDb): Promise<string> {
  const photos = []
  for (const { blob, ...row } of await db.photos.toArray())
    photos.push({ ...row, data: await toBase64(blob) })
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    events: await db.events.toArray(),
    products: await db.products.toArray(),
    stock: await db.stock.toArray(),
    movements: await db.movements.toArray(),
    sales: await db.sales.toArray(),
    settings: await db.settings.toArray(),
    photos,
  })
}

/** Empties this device only. It keeps who is signed in and which device this is. */
export async function startFresh(db: StoreDb): Promise<void> {
  const data = [db.events, db.products, db.stock, db.movements, db.sales, db.settings, db.photos]
  await db.transaction('rw', [...data, db.meta], async () => {
    await Promise.all(data.map((table) => table.clear()))
    await db.meta.bulkDelete(['pullCursor', 'dismissed', 'lastSyncAt', 'clockSkewMs'])
    await db.meta.put({ key: 'freshAt', value: new Date().toISOString() })
  })
}
