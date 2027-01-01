import type { StoreDb } from '../db/schema'
import type { StoreEvent } from '../domain/events'

const dismissedIds = async (db: StoreDb): Promise<string[]> =>
  ((await db.meta.get('dismissed'))?.value as string[] | undefined) ?? []

/** Records the server refused that the person has not dismissed, oldest first. */
export async function needingAttention(db: StoreDb): Promise<StoreEvent[]> {
  const gone = new Set(await dismissedIds(db))
  const refused = await db.events.where('syncState').equals('rejected').sortBy('deviceSeq')
  return refused.filter((e) => !gone.has(e.id))
}

/** Hides one item. The event itself is kept. */
export async function dismiss(db: StoreDb, id: string): Promise<void> {
  await db.transaction('rw', db.meta, async () => {
    await db.meta.put({ key: 'dismissed', value: [...(await dismissedIds(db)), id] })
  })
}
