import { ApiError, NetworkError, type ApiClient } from '../api/client'
import type { StoreDb } from '../db/schema'
import { applyPulled, markPushed, pullCursor } from '../db/syncModel'
import { toWire } from '../domain/eventRules'
import type { StoreEvent } from '../domain/events'
import { toBase64 } from '../media/base64'

export interface SyncOutcome {
  status: 'ok' | 'offline' | 'signed_out' | 'needs_fresh' | 'error'
  /** Events made by other people on this device, which only they can send. */
  waitingForOthers: number
  clockSkewMs: number | null
}

export interface SyncInput {
  db: StoreDb
  api: ApiClient
  user: { id: string }
  now?: () => Date
}

const MAX_EVENTS = 50
const MAX_CHARS = 100_000

const running = new WeakMap<StoreDb, Map<string, Promise<SyncOutcome>>>()

/** Sends this user's events, then fetches everyone's. A user's calls share the run in progress. */
export function syncOnce(input: SyncInput): Promise<SyncOutcome> {
  const runs = running.get(input.db) ?? new Map<string, Promise<SyncOutcome>>()
  running.set(input.db, runs)
  const current = runs.get(input.user.id)
  if (current) return current
  const next = run(input).finally(() => runs.delete(input.user.id))
  runs.set(input.user.id, next)
  return next
}

/** Data recorded before syncing existed is test data and must never reach the server. */
async function isFresh(db: StoreDb, now: Date): Promise<boolean> {
  return db.transaction('rw', db.meta, db.events, async () => {
    if (await db.meta.get('freshAt')) return true
    if ((await db.events.count()) > 0) return false
    await db.meta.put({ key: 'freshAt', value: now.toISOString() })
    return true
  })
}

const pendingEvents = (db: StoreDb) =>
  db.events.where('syncState').equals('pending').sortBy('deviceSeq')

/** The events that can be sent now. A void waits until its sale has reached the server. */
function sendable(pending: StoreEvent[], userId: string): StoreEvent[] {
  const unsentSales = new Set(
    pending
      .filter((e) => e.type === 'sale.created')
      .map((e) => (e.payload as { saleId: string }).saleId),
  )
  return pending.filter(
    (e) =>
      e.userId === userId &&
      !(e.type === 'sale.voided' && unsentSales.has((e.payload as { saleId: string }).saleId)),
  )
}

function firstBatch(events: StoreEvent[]): StoreEvent[] {
  const batch: StoreEvent[] = []
  let chars = 0
  for (const e of events.slice(0, MAX_EVENTS)) {
    chars += JSON.stringify(toWire(e)).length
    if (batch.length > 0 && chars > MAX_CHARS) break
    batch.push(e)
  }
  return batch
}

const photoIdOf = (e: StoreEvent): string | null =>
  e.type === 'product.saved' ? (e.payload as { photoId: string | null }).photoId : null

/** A photo the server will not take must not hold back the sales behind it. */
const refused = (error: unknown) =>
  error instanceof ApiError && (error.status === 400 || error.status === 413)

async function sendPhotos({ db, api }: SyncInput, events: StoreEvent[]): Promise<void> {
  const ids = new Set(events.map(photoIdOf).filter((id): id is string => id !== null))
  for (const id of ids) {
    const photo = await db.photos.get(id)
    if (!photo) continue
    const data = await toBase64(photo.blob)
    try {
      await api.putPhoto(id, data)
    } catch (error) {
      if (!refused(error)) throw error
    }
  }
}

async function push(input: SyncInput): Promise<number | null> {
  const { db, api, user, now = () => new Date() } = input
  let clockSkewMs: number | null = null
  for (;;) {
    const batch = firstBatch(sendable(await pendingEvents(db), user.id))
    if (batch.length === 0) return clockSkewMs
    await sendPhotos(input, batch)
    const answer = await api.pushEvents({
      deviceTime: now().toISOString(),
      events: batch.map(toWire),
    })
    clockSkewMs = answer.clockSkewMs
    await markPushed(db, answer.results)
    if (answer.results.some((r) => r.reason?.endsWith('_mismatch')))
      throw new Error('The sign-in changed while sending')
    // No answer for the first one: stop instead of sending the same batch forever.
    if ((await db.events.get(batch[0].id))?.syncState === 'pending') return clockSkewMs
  }
}

async function pull({ db, api }: SyncInput): Promise<void> {
  for (;;) {
    const page = await api.pullEvents(await pullCursor(db))
    await applyPulled(db, page.events)
    if (!page.hasMore || page.events.length === 0) return
  }
}

async function fetchPhotos({ db, api }: SyncInput): Promise<void> {
  const have = new Set(await db.photos.toCollection().primaryKeys())
  for (const { photoId } of await db.products.toArray()) {
    if (!photoId || have.has(photoId)) continue
    const photo = await api.getPhoto(photoId)
    if (!photo) continue
    const bytes = Uint8Array.from(atob(photo.data), (c) => c.charCodeAt(0))
    const blob = new Blob([bytes], { type: 'image/jpeg' })
    await db.photos.put({
      id: photoId,
      blob,
      bytes: photo.bytes,
      createdAt: new Date().toISOString(),
    })
    have.add(photoId)
  }
}

async function run(input: SyncInput): Promise<SyncOutcome> {
  const { db, user, now = () => new Date() } = input
  let status: SyncOutcome['status'] = 'ok'
  let clockSkewMs: number | null = null
  try {
    if (!(await isFresh(db, now()))) status = 'needs_fresh'
    else {
      clockSkewMs = await push(input)
      await pull(input)
      await fetchPhotos(input)
    }
  } catch (error) {
    if (error instanceof NetworkError) status = 'offline'
    else if (error instanceof ApiError && error.status === 401) status = 'signed_out'
    else status = 'error'
  }
  const waitingForOthers = (await pendingEvents(db)).filter((e) => e.userId !== user.id).length
  return { status, waitingForOthers, clockSkewMs }
}
