import { z } from 'zod'
import {
  parsePayload,
  payloadSchemas,
  type StoreEvent,
  type StoreEventType,
} from '../domain/events'
import { toBase64 } from '../media/base64'
import { ensureDevice } from './eventStore'
import { rebuildProjections } from './projections'
import type { StoreDb } from './schema'
import { storeTables } from './tables'

/** Everything recorded on this device, as text. Never the sign-in. */
export async function buildBackup(db: StoreDb): Promise<string> {
  const photos = []
  for (const { blob, ...row } of await db.photos.toArray())
    photos.push({ ...row, data: await toBase64(blob) })
  return JSON.stringify({
    exportedAt: new Date().toISOString(),
    // Only a device that has done "Start fresh" (or never held test data) has this.
    freshAt: (await db.meta.get('freshAt'))?.value,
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
  const data = [db.events, ...storeTables(db), db.photos]
  await db.transaction('rw', [...data, db.meta], async () => {
    await Promise.all(data.map((table) => table.clear()))
    await db.meta.bulkDelete(['pullCursor', 'dismissed', 'lastSyncAt', 'clockSkewMs'])
    await db.meta.put({ key: 'freshAt', value: new Date().toISOString() })
  })
}

export type RestoreProblem = 'unreadable' | 'test_data' | 'needs_fresh'

export class RestoreError extends Error {
  readonly problem: RestoreProblem

  constructor(problem: RestoreProblem) {
    super(problem)
    this.problem = problem
  }
}

const id = z.string().min(1).max(100)
const time = z.string().refine((v) => !Number.isNaN(Date.parse(v)))
const eventSchema = z.object({
  id,
  deviceId: id,
  userId: id,
  deviceSeq: z.number().int(),
  // A newer copy of the app may have recorded types this one does not know. They are kept.
  type: z.string().min(1).max(60),
  payload: z.unknown(),
  occurredAt: time,
  syncState: z.enum(['pending', 'confirmed', 'rejected']),
  serverSeq: z.number().int().optional(),
  rejectReason: z.string().optional(),
})
// The tables in the file are not read: they are rebuilt from the events.
const backupSchema = z.object({
  exportedAt: time,
  freshAt: time.optional(),
  events: z.array(eventSchema),
  photos: z.array(z.object({ id, data: z.base64(), bytes: z.number().int(), createdAt: time })),
})

export type Backup = z.infer<typeof backupSchema>

/** Checks the whole file before anything is written. Throws a RestoreError. */
export function readBackup(text: string): Backup {
  let backup: Backup
  try {
    backup = backupSchema.parse(JSON.parse(text))
    for (const e of backup.events)
      if (Object.hasOwn(payloadSchemas, e.type)) parsePayload(e.type as StoreEventType, e.payload)
  } catch {
    throw new RestoreError('unreadable')
  }
  // Records from before syncing were test data and must never reach the server.
  if (!backup.freshAt) throw new RestoreError('test_data')
  return backup
}

/** The events from the file that this device does not have, or only has as unsent. */
async function missing(db: StoreDb, backup: Backup): Promise<StoreEvent[]> {
  if (!(await db.meta.get('freshAt')) && (await db.events.count()) > 0)
    throw new RestoreError('needs_fresh')
  const here = await db.events.bulkGet(backup.events.map((e) => e.id))
  return backup.events.filter((e, i) => {
    const mine = here[i]
    return !mine || (mine.syncState === 'pending' && e.syncState === 'confirmed')
  }) as StoreEvent[]
}

export async function planRestore(db: StoreDb, backup: Backup) {
  const events = await missing(db, backup)
  return {
    exportedAt: backup.exportedAt,
    added: events.length,
    unsent: events.filter((e) => e.syncState === 'pending').length,
  }
}

/** Adds what the file has and this device lacks. It never removes or replaces sent records. */
export async function restoreBackup(db: StoreDb, backup: Backup): Promise<{ added: number }> {
  const photos = backup.photos.map(({ data, ...row }) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    return { ...row, blob: new Blob([bytes], { type: 'image/jpeg' }) }
  })
  const tables = [db.events, ...storeTables(db)]
  return db.transaction('rw', [...tables, db.photos, db.meta], async () => {
    const events = await missing(db, backup)
    await db.meta.put({ key: 'freshAt', value: backup.freshAt })
    await db.events.bulkPut(events)
    const have = new Set(await db.photos.toCollection().primaryKeys())
    await db.photos.bulkAdd(photos.filter((p) => !have.has(p.id)))

    // Unsent records are sent as this device, oldest first. The server knows each by its id,
    // so one that did arrive earlier is not counted twice.
    const { deviceId } = await ensureDevice(db)
    const pending = await db.events.where('syncState').equals('pending').toArray()
    pending.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.deviceSeq - b.deviceSeq)
    let next = ((await db.meta.get('nextDeviceSeq'))?.value as number | undefined) ?? 1
    for (const e of pending) await db.events.put({ ...e, deviceId, deviceSeq: next++ })
    await db.meta.put({ key: 'nextDeviceSeq', value: next })

    await rebuildProjections(db)
    return { added: events.length }
  })
}
