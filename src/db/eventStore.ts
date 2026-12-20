import { parsePayload, type StoreEvent, type StoreEventType } from '../domain/events'
import { newId } from '../domain/ids'
import type { StoreDb } from './schema'

export interface AppendInput {
  id?: string
  type: StoreEventType
  payload: unknown
  userId: string
}

/** The device's permanent id (made once) and a short code for receipt numbers. */
export async function ensureDevice(db: StoreDb): Promise<{ deviceId: string; deviceCode: string }> {
  return db.transaction('rw', db.meta, async () => {
    const row = await db.meta.get('deviceId')
    let deviceId = row?.value as string | undefined
    if (!deviceId) {
      deviceId = newId()
      await db.meta.put({ key: 'deviceId', value: deviceId })
    }
    return { deviceId, deviceCode: deviceId.slice(-4).toUpperCase() }
  })
}

/**
 * Stores one event. A repeated `id` returns the first event and stores nothing,
 * so retries are safe. The payload is validated before anything is written.
 */
export async function appendEvent(db: StoreDb, input: AppendInput): Promise<StoreEvent> {
  const payload = parsePayload(input.type, input.payload)
  return db.transaction('rw', db.events, db.meta, async () => {
    if (input.id) {
      const existing = await db.events.get(input.id)
      if (existing) return existing
    }
    const { deviceId } = await ensureDevice(db)
    const seqRow = await db.meta.get('nextDeviceSeq')
    const deviceSeq = (seqRow?.value as number | undefined) ?? 1
    await db.meta.put({ key: 'nextDeviceSeq', value: deviceSeq + 1 })
    const event: StoreEvent = {
      id: input.id ?? newId(),
      deviceId,
      userId: input.userId,
      deviceSeq,
      type: input.type,
      payload,
      occurredAt: new Date().toISOString(),
      syncState: 'pending',
    }
    await db.events.add(event)
    return event
  })
}

export async function pendingEvents(db: StoreDb): Promise<StoreEvent[]> {
  return db.events.where('syncState').equals('pending').sortBy('deviceSeq')
}
