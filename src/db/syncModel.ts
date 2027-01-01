import type { PulledEvent, PushResult } from '../api/types'
import type { StoreEvent } from '../domain/events'
import { applyEvent, orderEvents, rebuildProjections } from './projections'
import type { StoreDb } from './schema'

const allTables = (db: StoreDb) => [
  db.events,
  db.meta,
  db.products,
  db.stock,
  db.movements,
  db.sales,
  db.settings,
]

/** The number of the last event received from the server. */
export async function pullCursor(db: StoreDb): Promise<number> {
  return ((await db.meta.get('pullCursor'))?.value as number | undefined) ?? 0
}

/** True when another event already voided the same sale here. The server's order must decide. */
async function voidedTwice(db: StoreDb, e: PulledEvent): Promise<boolean> {
  const { saleId } = e.payload as { saleId: string }
  if (!(await db.sales.get(saleId))?.voidedAt) return false
  const other = await db.events
    .filter(
      (x) =>
        x.id !== e.id &&
        x.type === 'sale.voided' &&
        x.syncState !== 'rejected' &&
        (x.payload as { saleId: string }).saleId === saleId,
    )
    .first()
  return other !== undefined
}

/** Stores and applies one page of server events, and remembers how far we got, all or nothing. */
export async function applyPulled(db: StoreDb, events: PulledEvent[]): Promise<void> {
  if (events.length === 0) return
  await db.transaction('rw', allTables(db), async () => {
    let rebuild = false
    let cursor = await pullCursor(db)
    for (const pulled of [...events].sort((a, b) => a.serverSeq - b.serverSeq)) {
      const event: StoreEvent = { ...pulled, syncState: 'confirmed' }
      if (pulled.type === 'sale.voided' && (await voidedTwice(db, pulled))) rebuild = true
      await db.events.put(event)
      await applyEvent(db, event)
      cursor = Math.max(cursor, pulled.serverSeq)
    }
    if (rebuild) await rebuildProjections(db)
    else {
      // Edits not sent yet are newer than what just arrived, so they stay on top.
      // A held edit older than what the server now has stays underneath.
      for (const e of orderEvents(await db.events.toArray())) {
        const edit = e.type === 'product.saved' || e.type === 'settings.changed'
        if (e.syncState === 'pending' && edit) await applyEvent(db, e)
      }
    }
    await db.meta.put({ key: 'pullCursor', value: cursor })
  })
}

/** Records the server's answers. A refused event is kept, but no longer counts. */
export async function markPushed(db: StoreDb, results: PushResult[]): Promise<void> {
  await db.transaction('rw', allTables(db), async () => {
    let refused = false
    for (const r of results) {
      // Sent under someone else's sign-in: not a refusal. It waits for its own user.
      if (r.reason === 'user_mismatch' || r.reason === 'device_mismatch') continue
      if (r.status === 'rejected') {
        refused = true
        await db.events.update(r.id, { syncState: 'rejected', rejectReason: r.reason })
      } else {
        await db.events.update(r.id, { syncState: 'confirmed', serverSeq: r.serverSeq })
      }
    }
    if (refused) await rebuildProjections(db)
  })
}
