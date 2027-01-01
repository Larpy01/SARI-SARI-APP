import { createTestDb } from '../test/pgliteDb'
import { handleRequest, type Deps } from './app'

let close: () => Promise<void>
let reset: () => Promise<void>
let deps: Deps
let db: Deps['db']

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(async () => {
  await reset()
  deps = { db, setupCode: 'code' }
})

async function call(method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (token) headers.authorization = `Bearer ${token}`
  const response = await handleRequest(
    new Request(`https://store.example${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    deps,
  )
  return { status: response.status, body: (await response.json()) as any }
}

async function people() {
  const owner = await call('POST', '/api/auth/setup', {
    setupCode: 'code',
    username: 'maria',
    displayName: 'Maria',
    password: 'Maria-pass-1',
    deviceId: 'd1',
    deviceName: 'iPhone',
  })
  await call(
    'POST',
    '/api/users',
    { username: 'ana', displayName: 'Ana', password: 'Ana-pass-123' },
    owner.body.token,
  )
  const cashier = await call('POST', '/api/auth/login', {
    username: 'ana',
    password: 'Ana-pass-123',
    deviceId: 'd2',
    deviceName: 'iPad',
  })
  return { owner: owner.body, cashier: cashier.body }
}

const sale = (who: { user: { id: string } }, n: number) => ({
  id: `e${n}`,
  deviceId: 'd2',
  userId: who.user.id,
  deviceSeq: n + 1,
  type: 'sale.created',
  payload: {
    saleId: `s${n}`,
    receiptNo: `A-${n}`,
    lines: [
      {
        productId: 'p'.repeat(36),
        optionId: 'o'.repeat(36),
        name: 'Coke Sakto 290ml',
        label: 'Bottle',
        pieces: 1,
        qty: 1,
        unitPriceCentavos: 100,
      },
    ],
    totalCentavos: 100,
    payment: { method: 'cash' },
  },
  occurredAt: '2026-12-28T01:00:00.000Z',
})
const push = (events: unknown[]) => ({ deviceTime: new Date().toISOString(), events })

describe('sync and photo routes', () => {
  it('needs a signed-in user', async () => {
    for (const [method, path] of [
      ['POST', '/api/sync/push'],
      ['GET', '/api/sync/pull'],
      ['PUT', '/api/photos/a'],
      ['GET', '/api/photos/a'],
    ])
      expect((await call(method, path)).status).toBe(401)
  })

  it('takes a full push and gives it back', async () => {
    const { owner, cashier } = await people()
    const events = Array.from({ length: 50 }, (_, n) => sale(cashier, n))
    const sent = await call('POST', '/api/sync/push', push(events), cashier.token)
    expect(sent.status).toBe(200)
    expect(sent.body.results.every((r: any) => r.status === 'accepted')).toBe(true)
    expect(typeof sent.body.clockSkewMs).toBe('number')

    const all = await call('GET', '/api/sync/pull', undefined, owner.token)
    expect(all.body.events).toHaveLength(50)
    expect(all.body.events[0].serverSeq).toBe(1)
    const some = await call('GET', '/api/sync/pull?after=48&limit=1', undefined, cashier.token)
    expect(some.body.events.map((e: any) => e.serverSeq)).toEqual([49])
    expect((await call('GET', '/api/sync/pull?after=abc', undefined, owner.token)).status).toBe(400)
  })

  it('limits body sizes', async () => {
    const { owner } = await people()
    const huge = push([{ x: 'a'.repeat(130_000) }])
    expect((await call('POST', '/api/sync/push', huge, owner.token)).status).toBe(413)
    const login = { username: 'a'.repeat(11_000) }
    expect((await call('POST', '/api/auth/login', login)).status).toBe(413)
  })

  it('shuts out a revoked device', async () => {
    const { owner, cashier } = await people()
    await call('POST', '/api/devices/d2/revoke', undefined, owner.token)
    expect((await call('POST', '/api/sync/push', push([]), cashier.token)).status).toBe(401)
    expect((await call('GET', '/api/sync/pull', undefined, cashier.token)).status).toBe(401)
  })

  it('stores and serves photos', async () => {
    const { cashier } = await people()
    const data = Buffer.from('photo').toString('base64')
    const put = (body: unknown) => call('PUT', '/api/photos/p-1', body, cashier.token)
    expect((await put({ data })).body).toEqual({ ok: true })
    const got = await call('GET', '/api/photos/p-1', undefined, cashier.token)
    expect(got.body).toEqual({ data, bytes: 5 })
    const missing = await call('GET', '/api/photos/none', undefined, cashier.token)
    expect([missing.status, missing.body.error.code]).toEqual([404, 'not_found'])
    expect((await put({ data: 'a'.repeat(500_000) })).status).toBe(413)
    expect((await put({ data: '!!!!' })).status).toBe(400)
  })
})
