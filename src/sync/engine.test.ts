/// <reference types="node" />
import { Blob as NodeBlob } from 'node:buffer'
import { ApiError, NetworkError } from '../api/client'
import type { PulledEvent, PushResult, WireEvent } from '../api/types'
import { recordEvent } from '../db/record'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { makeFakeApi } from '../test/fakeApi'
import { productPayload, salePayload } from '../test/fixtures'
import { syncOnce } from './engine'

let db: StoreDb
beforeEach(() => {
  db = openStoreDb('test-' + newId())
})
afterEach(() => db.close())

const user = { id: 'me' }
const sell = (saleId: string, userId = 'me') =>
  recordEvent(db, { type: 'sale.created', payload: salePayload({ saleId }), userId })
const voidIt = (saleId: string) =>
  recordEvent(db, {
    type: 'sale.voided',
    payload: { saleId, reason: 'x', returned: true },
    userId: 'me',
  })

/** A small server: numbers what it gets, answers 'duplicate' the second time. */
function server() {
  const stored: PulledEvent[] = []
  const batches: WireEvent[][] = []
  const api = makeFakeApi({
    pushEvents: async ({ events }) => {
      batches.push(events)
      const results: PushResult[] = events.map((e) => {
        const old = stored.find((s) => s.id === e.id)
        if (old) return { id: e.id, status: 'duplicate', serverSeq: old.serverSeq }
        stored.push({ ...e, serverSeq: stored.length + 1 })
        return { id: e.id, status: 'accepted', serverSeq: stored.length }
      })
      return { results, clockSkewMs: 5 }
    },
    pullEvents: async (after) => ({
      events: stored.filter((e) => e.serverSeq > after).slice(0, 2),
      hasMore: stored.filter((e) => e.serverSeq > after).length >= 2,
    }),
  })
  const sent = () => batches.flat().map((e) => e.type)
  return { api, stored, batches, sent }
}
const pending = () => db.events.where('syncState').equals('pending').count()
const fresh = () => db.meta.put({ key: 'freshAt', value: 'x' })

describe('syncOnce', () => {
  it('pushes in device order, at most 50 at a time, then pulls every page', async () => {
    await fresh()
    for (let i = 0; i < 60; i++) await sell(`s${i}`)
    const s = server()
    const outcome = await syncOnce({ db, api: s.api, user })
    expect(outcome).toMatchObject({ status: 'ok', waitingForOthers: 0, clockSkewMs: 5 })
    expect(s.batches.map((b) => b.length)).toEqual([50, 10])
    expect(s.batches.flat().map((e) => e.deviceSeq)).toEqual(
      Array.from({ length: 60 }, (_, i) => i + 1),
    )
    expect(await pending()).toBe(0)
    expect(await db.sales.count()).toBe(60)
  })

  it('splits a batch that would be too big', async () => {
    await fresh()
    for (let i = 0; i < 4; i++)
      await recordEvent(db, {
        type: 'product.saved',
        payload: productPayload({ productId: `p${i}`, name: 'n'.repeat(40_000) }),
        userId: 'me',
      })
    const s = server()
    await syncOnce({ db, api: s.api, user })
    expect(s.batches.map((b) => b.length)).toEqual([2, 2])
  })

  it('leaves other people’s events waiting, and a void of their unsent sale', async () => {
    await fresh()
    await sell('cashier-sale', 'ana')
    await voidIt('cashier-sale')
    await sell('old', 'local-owner')
    await sell('own')
    await voidIt('own')
    const s = server()
    const outcome = await syncOnce({ db, api: s.api, user })
    expect(s.sent()).toEqual(['sale.created', 'sale.voided'])
    expect(outcome.waitingForOthers).toBe(2)
    expect(await pending()).toBe(3)
  })

  it('sends nothing from a device that still holds test data', async () => {
    await sell('s1')
    const s = server()
    expect((await syncOnce({ db, api: s.api, user })).status).toBe('needs_fresh')
    expect(s.batches).toEqual([])
  })

  it('marks an empty device as fresh', async () => {
    const s = server()
    expect((await syncOnce({ db, api: s.api, user })).status).toBe('ok')
    await sell('s1')
    await syncOnce({ db, api: s.api, user })
    expect(s.sent()).toEqual(['sale.created'])
  })

  it('does not double anything when the answer is lost', async () => {
    await fresh()
    await sell('s1')
    const s = server()
    const lossy = makeFakeApi({
      ...s.api,
      pushEvents: async (input) => {
        await s.api.pushEvents(input)
        throw new NetworkError()
      },
    })
    expect((await syncOnce({ db, api: lossy, user })).status).toBe('offline')
    expect(await pending()).toBe(1)
    await syncOnce({ db, api: s.api, user })
    expect(s.stored).toHaveLength(1)
    expect((await db.stock.get('p1'))?.pieces).toBe(-1)
    expect(await pending()).toBe(0)
  })

  it('keeps everything when signed out or failing', async () => {
    await fresh()
    await sell('s1')
    const failing = (status: number) =>
      makeFakeApi({
        pushEvents: async () => {
          throw new ApiError(status, 'x', 'x')
        },
      })
    expect((await syncOnce({ db, api: failing(401), user })).status).toBe('signed_out')
    expect((await syncOnce({ db, api: failing(500), user })).status).toBe('error')
    expect(await pending()).toBe(1)
  })

  it('runs only once at a time', async () => {
    await fresh()
    await sell('s1')
    const s = server()
    const [a, b] = await Promise.all([
      syncOnce({ db, api: s.api, user }),
      syncOnce({ db, api: s.api, user }),
    ])
    expect(a).toBe(b)
    expect(s.sent()).toEqual(['sale.created'])
  })

  it('sends a product photo first and fetches the ones it lacks', async () => {
    await fresh()
    await db.photos.put({
      id: 'mine',
      blob: new NodeBlob(['abc']) as unknown as Blob,
      bytes: 3,
      createdAt: 'x',
    })
    await recordEvent(db, {
      type: 'product.saved',
      payload: productPayload({ photoId: 'mine' }),
      userId: 'me',
    })
    const s = server()
    s.stored.push({
      id: 'o1',
      deviceId: 'o',
      userId: 'u2',
      deviceSeq: 1,
      type: 'product.saved',
      payload: productPayload({ productId: 'p2', photoId: 'theirs' }),
      occurredAt: '2026-12-28T00:00:00.000Z',
      serverSeq: 1,
    })
    const calls: string[] = []
    const api = makeFakeApi({
      ...s.api,
      pushEvents: async (input) => {
        calls.push('push')
        return s.api.pushEvents(input)
      },
      putPhoto: async (id, data) => void calls.push(`put ${id} ${data}`),
      getPhoto: async () => ({ data: btoa('xyz!'), bytes: 4 }),
    })
    await syncOnce({ db, api, user })
    expect(calls).toEqual(['put mine YWJj', 'push'])
    expect((await db.photos.get('theirs'))?.bytes).toBe(4)
  })
})

describe('found in review', () => {
  it('keeps sales pending when the signed-in user changed during a sync', async () => {
    await fresh()
    await sell('s1', 'ana')
    const api = makeFakeApi({
      pushEvents: async ({ events }) => ({
        results: events.map((e) => ({ id: e.id, status: 'rejected', reason: 'user_mismatch' })),
        clockSkewMs: null,
      }),
    })
    expect((await syncOnce({ db, api, user: { id: 'ana' } })).status).toBe('error')
    expect(await pending()).toBe(1)
    expect(await db.sales.count()).toBe(1)
    expect((await db.stock.get('p1'))?.pieces).toBe(-1)
  })

  it('gives a second user their own run', async () => {
    await fresh()
    await sell('a', 'ana')
    await sell('b', 'me')
    const s = server()
    await Promise.all([
      syncOnce({ db, api: s.api, user: { id: 'ana' } }),
      syncOnce({ db, api: s.api, user }),
    ])
    expect(s.stored.map((e) => e.userId).sort()).toEqual(['ana', 'me'])
  })

  it('sends the photo of a product saved while a push is running', async () => {
    await fresh()
    await sell('s1')
    const s = server()
    const photos: string[] = []
    let added = false
    const api = makeFakeApi({
      ...s.api,
      putPhoto: async (id) => void photos.push(id),
      getPhoto: async () => null,
      pushEvents: async (input) => {
        if (!added) {
          added = true
          await db.photos.put({
            id: 'late',
            blob: new NodeBlob(['abc']) as unknown as Blob,
            bytes: 3,
            createdAt: 'x',
          })
          await recordEvent(db, {
            type: 'product.saved',
            payload: productPayload({ photoId: 'late' }),
            userId: 'me',
          })
        }
        return s.api.pushEvents(input)
      },
    })
    await syncOnce({ db, api, user })
    expect(photos).toEqual(['late'])
  })
})
