import { wireEventSchema, permissionsFor, type WireEvent } from '../../src/domain/eventRules'
import { parsePayload, type ProductSavedPayload } from '../../src/domain/events'
import { can } from '../../src/domain/permissions'
import { changesPrices, type PriceFields } from '../../src/domain/pricing'
import type { AuthUser } from './auth'
import { iso, type Db } from './db'
import { ApiError } from './errors'

export type PushReason =
  'invalid' | 'forbidden' | 'forbidden_price' | 'user_mismatch' | 'device_mismatch' | 'clock_ahead'

export interface PushResult {
  id: string
  status: 'accepted' | 'duplicate' | 'rejected'
  serverSeq?: number
  reason?: PushReason
}

export interface PushResponse {
  results: PushResult[]
  clockSkewMs: number | null
}

export interface PulledEvent extends WireEvent {
  serverSeq: number
}

export interface PullResponse {
  events: PulledEvent[]
  hasMore: boolean
}

export const MAX_PUSH_EVENTS = 50
export const MAX_PULL_EVENTS = 100

const COUNT_AHEAD_LIMIT_MS = 10 * 60_000
// Held while a push is stored, so event numbers are committed in order.
const PUSH_LOCK_KEY = 7002

// Text that Postgres cannot keep in jsonb (a NUL or half of a character pair). One such event
// would make the whole statement fail, so it is refused on its own.
const UNSTORABLE = /(?<!\\)(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/i

interface Checked {
  event: WireEvent
  occurredAt: string
}

/** The event with a clean payload and time, or null when its shape is wrong. */
function check(raw: unknown): Checked | null {
  const parsed = wireEventSchema.safeParse(raw)
  if (!parsed.success) return null
  const time = new Date(parsed.data.occurredAt)
  const year = time.getUTCFullYear()
  if (year < 2000 || year > 2100) return null
  try {
    const payload = parsePayload(parsed.data.type, parsed.data.payload)
    const event = { ...parsed.data, payload }
    if (UNSTORABLE.test(JSON.stringify(event))) return null
    return { event, occurredAt: time.toISOString() }
  } catch {
    return null
  }
}

const idOf = (raw: unknown): string => {
  const id = (raw as { id?: unknown } | null)?.id
  return typeof id === 'string' ? id : ''
}

interface Stored {
  price: PriceFields
  seq: number
}

/** The newest stored price fields of the products a cashier is editing. */
async function storedPrices(db: Db, events: Checked[]): Promise<Map<string, Stored>> {
  const ids = events
    .filter((c) => c.event.type === 'product.saved')
    .map((c) => (c.event.payload as ProductSavedPayload).productId)
  if (ids.length === 0) return new Map()
  const rows = await db.query(
    `select distinct on (payload->>'productId') payload, seq::text as seq from events
     where type = 'product.saved' and payload->>'productId' = any($1::text[])
     order by payload->>'productId', seq desc`,
    [ids],
  )
  return new Map(
    rows.map((r) => {
      const p = r.payload as ProductSavedPayload
      return [p.productId, { price: p, seq: Number(r.seq) }]
    }),
  )
}

export async function pushEvents(
  db: Db,
  caller: { user: AuthUser; deviceId: string },
  body: { deviceTime: string; events: unknown[] },
): Promise<PushResponse> {
  if (body.events.length > MAX_PUSH_EVENTS) {
    throw new ApiError(400, 'invalid_request', `Send at most ${MAX_PUSH_EVENTS} events at a time`)
  }
  const now = Date.now()
  const skew = Date.parse(body.deviceTime) - now
  const clockSkewMs = Number.isNaN(skew) ? null : skew

  const results: PushResult[] = body.events.map((raw) => ({ id: idOf(raw), status: 'rejected' }))
  const reject = (index: number, reason: PushReason) => (results[index].reason = reason)

  const candidates: (Checked & { index: number })[] = []
  body.events.forEach((raw, index) => {
    const checked = check(raw)
    if (!checked) return reject(index, 'invalid')
    const { event } = checked
    if (event.userId !== caller.user.id) return reject(index, 'user_mismatch')
    if (event.deviceId !== caller.deviceId) return reject(index, 'device_mismatch')
    if (!permissionsFor(event.type, event.payload).every((p) => can(caller.user.role, p)))
      return reject(index, 'forbidden')
    if (
      (event.type === 'stock.counted' || event.type === 'money.counted') &&
      Date.parse(checked.occurredAt) > now + COUNT_AHEAD_LIMIT_MS
    )
      return reject(index, 'clock_ahead')
    candidates.push({ ...checked, index })
  })
  candidates.sort((a, b) => a.event.deviceSeq - b.event.deviceSeq)

  // A cashier may edit a product, but not what it costs or sells for.
  const accepted: (Checked & { index: number; guard?: { productId: string; seq: number } })[] = []
  const tooDear: typeof candidates = []
  const checkPrices = !can(caller.user.role, 'product.price')
  const newest = checkPrices ? await storedPrices(db, candidates) : new Map<string, Stored>()
  const prices = new Map([...newest].map(([productId, s]) => [productId, s.price]))
  for (const candidate of candidates) {
    if (checkPrices && candidate.event.type === 'product.saved') {
      const next = candidate.event.payload as ProductSavedPayload
      const before = prices.get(next.productId)
      if (before && changesPrices(before, next)) {
        tooDear.push(candidate)
        continue
      }
      prices.set(next.productId, next)
      // Stored only if nobody saved this product between this check and the insert.
      const guard = { productId: next.productId, seq: newest.get(next.productId)?.seq ?? 0 }
      accepted.push({ ...candidate, guard })
      continue
    }
    accepted.push(candidate)
  }

  // An edit that was stored earlier and is being retried is not a new price change.
  if (tooDear.length > 0) {
    const rows = await db.query(
      `select id, seq::text as seq from events where id = any($1::text[])`,
      [tooDear.map((c) => c.event.id)],
    )
    const known = new Map(rows.map((r) => [String(r.id), Number(r.seq)]))
    for (const { event, index } of tooDear) {
      const serverSeq = known.get(event.id)
      if (serverSeq === undefined) reject(index, 'forbidden_price')
      else results[index] = { id: event.id, status: 'duplicate', serverSeq }
    }
  }

  if (accepted.length === 0) return { results, clockSkewMs }

  const first = new Map<string, (typeof accepted)[number]>()
  for (const c of accepted) if (!first.has(c.event.id)) first.set(c.event.id, c)
  const incoming = [...first.values()].map(({ event, occurredAt, guard }) => ({
    guard_product: guard?.productId ?? null,
    guard_seq: guard?.seq ?? null,
    id: event.id,
    device_id: event.deviceId,
    user_id: event.userId,
    device_seq: event.deviceSeq,
    type: event.type,
    payload: event.payload,
    occurred_at: occurredAt,
  }))
  const [, rows] = await db.batch([
    { text: `select pg_advisory_xact_lock(${PUSH_LOCK_KEY})` },
    {
      text: `with incoming as (
               select * from jsonb_to_recordset($1::jsonb)
                 as e(id text, device_id text, user_id uuid, device_seq int, type text,
                      payload jsonb, occurred_at timestamptz, guard_product text,
                      guard_seq bigint)
             ), inserted as (
               insert into events (id, device_id, user_id, device_seq, type, payload, occurred_at)
               select id, device_id, user_id, device_seq, type, payload, occurred_at
               from incoming i
               where i.guard_product is null or i.guard_seq = (
                 select coalesce(max(p.seq), 0) from events p
                 where p.type = 'product.saved' and p.payload->>'productId' = i.guard_product)
               order by device_seq
               on conflict (id) do nothing
               returning id, seq
             )
             select i.id, coalesce(n.seq, x.seq)::text as seq, (n.id is null) as duplicate
             from incoming i
             left join inserted n on n.id = i.id
             left join events x on x.id = i.id
             order by i.device_seq`,
      params: [JSON.stringify(incoming)],
    },
  ])
  const stored = new Map(rows.map((r) => [String(r.id), r]))
  const changedMeanwhile: typeof accepted = []
  for (const c of accepted) {
    const row = stored.get(c.event.id)!
    if (row.seq === null) {
      changedMeanwhile.push(c)
      continue
    }
    const duplicate = row.duplicate === true || first.get(c.event.id) !== c
    results[c.index] = {
      id: c.event.id,
      status: duplicate ? 'duplicate' : 'accepted',
      serverSeq: Number(row.seq),
    }
  }
  // Check those again against what is stored now.
  if (changedMeanwhile.length > 0) {
    const again = await pushEvents(db, caller, {
      deviceTime: body.deviceTime,
      events: changedMeanwhile.map((c) => body.events[c.index]),
    })
    changedMeanwhile.forEach((c, i) => (results[c.index] = again.results[i]))
  }
  return { results, clockSkewMs }
}

export async function pullEvents(db: Db, after: number, limit: number): Promise<PullResponse> {
  if (!Number.isInteger(after) || after < 0) {
    throw new ApiError(400, 'invalid_request', 'after must be a whole number of 0 or more')
  }
  const size = Math.min(MAX_PULL_EVENTS, Math.max(1, Math.trunc(limit) || 1))
  const rows = await db.query(
    `select seq::text as seq, id, device_id, user_id, device_seq, type, payload,
            ${iso('occurred_at')} as occurred_at
     from events where events.seq > $1 order by events.seq limit $2`,
    [after, size],
  )
  return {
    events: rows.map((r) => ({
      serverSeq: Number(r.seq),
      id: String(r.id),
      deviceId: String(r.device_id),
      userId: String(r.user_id),
      deviceSeq: Number(r.device_seq),
      type: r.type as WireEvent['type'],
      payload: r.payload,
      occurredAt: new Date(String(r.occurred_at)).toISOString(),
    })),
    hasMore: rows.length === size,
  }
}
