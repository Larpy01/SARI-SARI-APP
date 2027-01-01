import { ApiError, createApiClient, type ApiClient } from '../../src/api/client'
import { createTestDb } from '../test/pgliteDb'
import { handleRequest, type Deps } from './app'
import type { Db } from './db'

// The real app client talking to the real server code and a real (in-process) Postgres.
// It catches any mismatch between what the app expects and what the server sends.

let db: Db
let close: () => Promise<void>
let reset: () => Promise<void>
let deps: Deps

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(async () => {
  await reset()
  deps = { db, setupCode: 'the-setup-code' }
})

/** An app client whose "network" is a direct call into the server. */
function client(): { api: ApiClient; setToken(token: string | null): void } {
  let token: string | null = null
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) =>
    handleRequest(new Request(String(input), init), deps)) as typeof fetch
  return {
    api: createApiClient({ getToken: () => token, fetchFn, baseUrl: 'https://store.example' }),
    setToken: (t) => {
      token = t
    },
  }
}

const maria = { username: 'maria', displayName: 'Maria Santos', password: 'Maria-pass-1' }

async function ownerClient() {
  const c = client()
  const session = await c.api.setup({
    setupCode: 'the-setup-code',
    ...maria,
    deviceId: 'dev-phone',
    deviceName: 'iPhone',
  })
  c.setToken(session.token)
  return { ...c, session }
}

async function cashierClient() {
  const c = client()
  const session = await c.api.login({
    username: 'ana',
    password: 'Ana-pass-123',
    deviceId: 'dev-ipad',
    deviceName: 'iPad',
  })
  c.setToken(session.token)
  return { ...c, session }
}

describe('app client against the real server', () => {
  it('sets up the owner and reads back who is signed in', async () => {
    const { api, session } = await ownerClient()
    expect(session.user).toMatchObject({
      username: 'maria',
      role: 'owner',
      displayName: 'Maria Santos',
    })
    expect(session.expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(await api.me()).toEqual(session.user)
    expect(await client().api.status()).toEqual({ needsSetup: false })
  })

  it('has the owner add a cashier who then signs in with limited rights', async () => {
    const owner = await ownerClient()
    const created = await owner.api.createCashier({
      username: 'ana',
      displayName: 'Ana Reyes',
      password: 'Ana-pass-123',
    })
    expect(created).toMatchObject({ username: 'ana', role: 'cashier', active: true })
    const users = await owner.api.listUsers()
    expect(users.map((u) => u.username)).toEqual(['maria', 'ana'])
    expect(users[0].lastLoginAt).toMatch(/^\d{4}/)

    const cashier = await cashierClient()
    expect(cashier.session.user.role).toBe('cashier')
    const refused = await cashier.api.listUsers().catch((e) => e)
    expect(refused).toBeInstanceOf(ApiError)
    expect(refused).toMatchObject({ status: 403, code: 'forbidden' })
  })

  it('lists devices and lets the owner block and allow one', async () => {
    const owner = await ownerClient()
    await owner.api.createCashier({
      username: 'ana',
      displayName: 'Ana Reyes',
      password: 'Ana-pass-123',
    })
    const cashier = await cashierClient()

    const devices = await owner.api.listDevices()
    expect(devices.find((d) => d.id === 'dev-ipad')).toMatchObject({
      name: 'iPad',
      revoked: false,
      lastUser: 'Ana Reyes',
    })

    await owner.api.revokeDevice('dev-ipad')
    expect(await cashier.api.me().catch((e) => e)).toMatchObject({ status: 401 })
    expect((await owner.api.listDevices()).find((d) => d.id === 'dev-ipad')?.revoked).toBe(true)
    expect(
      await client()
        .api.login({
          username: 'ana',
          password: 'Ana-pass-123',
          deviceId: 'dev-ipad',
          deviceName: 'iPad',
        })
        .catch((e) => e),
    ).toMatchObject({ code: 'device_revoked' })

    await owner.api.restoreDevice('dev-ipad')
    await cashierClient()
  })

  it('resets and changes passwords, and deactivates a user', async () => {
    const owner = await ownerClient()
    const ana = await owner.api.createCashier({
      username: 'ana',
      displayName: 'Ana Reyes',
      password: 'Ana-pass-123',
    })
    await owner.api.resetPassword(ana.id, 'Brand-new-pass-1')
    const fresh = client()
    const session = await fresh.api.login({
      username: 'ana',
      password: 'Brand-new-pass-1',
      deviceId: 'dev-ipad',
      deviceName: 'iPad',
    })
    fresh.setToken(session.token)
    await expect(fresh.api.changePassword('wrong-current', 'Another-pass-1')).rejects.toMatchObject(
      {
        code: 'invalid_credentials',
      },
    )
    await fresh.api.changePassword('Brand-new-pass-1', 'Another-pass-1')

    await owner.api.setActive(ana.id, false)
    expect(await fresh.api.me().catch((e) => e)).toMatchObject({ status: 401 })
    expect((await owner.api.listUsers()).find((u) => u.id === ana.id)?.active).toBe(false)
  })

  it('reports wrong passwords, a wrong setup code and lockout with the codes the screens expect', async () => {
    const c = client()
    await expect(
      c.api.setup({ setupCode: 'guess', ...maria, deviceId: 'd', deviceName: 'n' }),
    ).rejects.toMatchObject({ status: 403, code: 'invalid_setup_code' })
    await ownerClient()
    await expect(
      client().api.setup({
        setupCode: 'the-setup-code',
        ...maria,
        deviceId: 'd2',
        deviceName: 'n',
      }),
    ).rejects.toMatchObject({ status: 409, code: 'conflict' })
    for (let i = 0; i < 5; i++) {
      await expect(
        c.api.login({ username: 'maria', password: 'wrong-pass', deviceId: 'd', deviceName: 'n' }),
      ).rejects.toMatchObject({ code: 'invalid_credentials' })
    }
    await expect(
      c.api.login({ username: 'maria', password: maria.password, deviceId: 'd', deviceName: 'n' }),
    ).rejects.toMatchObject({ status: 429, code: 'locked' })
  })

  it('signs out for real', async () => {
    const owner = await ownerClient()
    await owner.api.logout()
    expect(await owner.api.me().catch((e) => e)).toMatchObject({ status: 401 })
  })
})

describe('sync through the real client', () => {
  it('pushes from one device, pulls on another, and round-trips a photo', async () => {
    const owner = await ownerClient()
    await owner.api.createCashier({
      username: 'ana',
      displayName: 'Ana',
      password: 'Ana-pass-123',
    })
    const cashier = await cashierClient()
    const event = (id: string, payload: unknown) => ({
      id,
      deviceId: 'dev-phone',
      userId: owner.session.user.id,
      deviceSeq: 1,
      type: 'stock.received' as const,
      payload,
      occurredAt: new Date().toISOString(),
    })
    const pushed = await owner.api.pushEvents({
      deviceTime: new Date().toISOString(),
      events: [event('good', { productId: 'p', pieces: 2 }), event('bad', {})],
    })
    expect(pushed.results).toMatchObject([
      { id: 'good', status: 'accepted', serverSeq: 1 },
      { id: 'bad', status: 'rejected', reason: 'invalid' },
    ])
    const pulled = await cashier.api.pullEvents(0)
    expect(pulled.events.map((e) => e.id)).toEqual(['good'])

    await owner.api.putPhoto('photo-1', 'AAAA')
    expect(await cashier.api.getPhoto('photo-1')).toEqual({ data: 'AAAA', bytes: 3 })
    expect(await cashier.api.getPhoto('nothing')).toBeNull()
  })
})
