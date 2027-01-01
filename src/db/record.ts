import type { StoreEvent } from '../domain/events'
import { appendEvent, type AppendInput } from './eventStore'
import { applyEvent } from './projections'
import type { StoreDb } from './schema'

/**
 * Stores an event and updates the local tables in one transaction.
 * A repeated id returns the first event and applies nothing twice.
 */
export async function recordEvent(db: StoreDb, input: AppendInput): Promise<StoreEvent> {
  return db.transaction(
    'rw',
    [db.events, db.meta, db.products, db.stock, db.movements, db.sales, db.settings],
    async () => {
      if (input.id) {
        const existing = await db.events.get(input.id)
        if (existing) return existing
      }
      const event = await appendEvent(db, input)
      await applyEvent(db, event)
      return event
    },
  )
}
