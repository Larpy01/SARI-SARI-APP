import { createTestDb } from '../test/pgliteDb'
import { handleRequest, type Deps } from './app'
import type { Db } from './db'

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
  bodies.length = 0
})

/** Every response body, so one test can search them all for secrets. */
const bodies: string[] = []

async function call(method: string, path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (token) headers.authorization = `Bearer ${token}`
  const request = new Request(`https://store.example${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const response = await handleRequest(request, deps)
  const text = await response.text()
  bodies.push(text)
  return {
    status: response.status,
    body: text ? JSON.parse(text) : null,
    headers: response.headers,
  }
}

const phone = { deviceId: 'dev-phone', deviceName: 'iPhone' }
const ipad = { deviceId: 'dev-ipad', deviceName: 'iPad' }
const maria = { username: 'maria', displayName: 'Maria Santos', password: 'Maria-pass-1' }

async function setupOwner() {
  const res = await call('POST', '/api/auth/setup', {
    setupCode: 'the-setup-code',
    ...maria,
    ...phone,
  })
  return res.body.token as string
}

async function makeCashier(ownerToken: string) {
  const res = await call(
    'POST',
    '/api/users',
    { username: 'ana', displayName: 'Ana Reyes', password: 'Ana-pass-123' },
    ownerToken,
  )
  const login = await call('POST', '/api/auth/login', {
    username: 'ana',
    password: 'Ana-pass-123',
    ...ipad,
  })
  return { id: res.body.user.id as string, token: login.body.token as string }
}

describe('first owner', () => {
  it('goes from needing setup to a signed-in owner', async () => {
    expect((await call('GET', '/api/auth/status')).body).toEqual({ needsSetup: true })
    const token = await setupOwner()
    const me = await call('GET', '/api/me', undefined, token)
    expect(me.status).toBe(200)
    expect(me.body.user).toMatchObject({ username: 'maria', role: 'owner' })
    expect((await call('GET', '/api/auth/status')).body).toEqual({ needsSetup: false })
  })

  it('refuses a wrong setup code and a second setup (review focus 7)', async () => {
    const wrong = await call('POST', '/api/auth/setup', { setupCode: 'guess', ...maria, ...phone })
    expect(wrong).toMatchObject({ status: 403, body: { error: { code: 'invalid_setup_code' } } })
    expect((await call('GET', '/api/auth/status')).body.needsSetup).toBe(true)
    await setupOwner()
    const again = await call('POST', '/api/auth/setup', {
      setupCode: 'the-setup-code',
      ...maria,
      ...phone,
    })
    expect(again.status).toBe(409)
  })

  it('never accepts an empty setup code, even when none is configured', async () => {
    deps = { db, setupCode: '' }
    const res = await call('POST', '/api/auth/setup', { setupCode: '', ...maria, ...phone })
    expect(res.status).toBe(400)
    const res2 = await call('POST', '/api/auth/setup', { setupCode: 'x', ...maria, ...phone })
    expect(res2.status).toBe(403)
  })
})

describe('sign-in and permissions', () => {
  it('lets the owner create a cashier, who then signs in but cannot use owner routes (review focus 4)', async () => {
    const ownerToken = await setupOwner()
    const cashier = await makeCashier(ownerToken)
    expect(cashier.token).toBeTruthy()
    for (const [method, path] of [
      ['GET', '/api/users'],
      ['GET', '/api/devices'],
      ['POST', `/api/users/${cashier.id}/active`],
      ['POST', '/api/devices/dev-phone/revoke'],
    ] as const) {
      const res = await call(
        method,
        path,
        method === 'POST' ? { active: false } : undefined,
        cashier.token,
      )
      expect(res.status).toBe(403)
    }
    const list = await call('GET', '/api/users', undefined, ownerToken)
    expect(list.body.users.map((u: { username: string }) => u.username)).toEqual(['maria', 'ana'])
  })

  it('answers 401 with no token, a wrong token and after sign-out', async () => {
    const token = await setupOwner()
    expect((await call('GET', '/api/me')).status).toBe(401)
    expect((await call('GET', '/api/me', undefined, 'nonsense')).status).toBe(401)
    expect((await call('POST', '/api/auth/logout', undefined, token)).status).toBe(200)
    expect((await call('GET', '/api/me', undefined, token)).status).toBe(401)
  })

  it('locks after five wrong passwords (review focus 2)', async () => {
    await setupOwner()
    for (let i = 0; i < 5; i++) {
      const res = await call('POST', '/api/auth/login', {
        username: 'maria',
        password: 'wrong-pass',
        ...ipad,
      })
      expect(res.status).toBe(401)
    }
    const locked = await call('POST', '/api/auth/login', {
      username: 'maria',
      password: 'Maria-pass-1',
      ...ipad,
    })
    expect(locked).toMatchObject({ status: 429, body: { error: { code: 'locked' } } })
  })

  it('cuts a device off when the owner revokes it', async () => {
    const ownerToken = await setupOwner()
    const cashier = await makeCashier(ownerToken)
    expect((await call('GET', '/api/me', undefined, cashier.token)).status).toBe(200)
    const revoke = await call('POST', '/api/devices/dev-ipad/revoke', undefined, ownerToken)
    expect(revoke.status).toBe(200)
    expect((await call('GET', '/api/me', undefined, cashier.token)).status).toBe(401)
    const devices = await call('GET', '/api/devices', undefined, ownerToken)
    expect(devices.body.devices.find((d: { id: string }) => d.id === 'dev-ipad').revoked).toBe(true)
    expect(
      (await call('POST', '/api/devices/dev-ipad/restore', undefined, ownerToken)).status,
    ).toBe(200)
  })

  it('shows a role change straight away on /api/me', async () => {
    const ownerToken = await setupOwner()
    const cashier = await makeCashier(ownerToken)
    await db.query(`update users set role = 'owner' where username = 'ana'`)
    const me = await call('GET', '/api/me', undefined, cashier.token)
    expect(me.body.user.role).toBe('owner')
  })
})

describe('users', () => {
  it('refuses deactivating yourself, and refuses a malformed id', async () => {
    const ownerToken = await setupOwner()
    const me = await call('GET', '/api/me', undefined, ownerToken)
    const self = await call(
      'POST',
      `/api/users/${me.body.user.id}/active`,
      { active: false },
      ownerToken,
    )
    expect(self.status).toBe(400)
    const bad = await call('POST', '/api/users/not-a-uuid/active', { active: false }, ownerToken)
    expect(bad.status).toBe(400)
  })

  it('resets a cashier’s password', async () => {
    const ownerToken = await setupOwner()
    const cashier = await makeCashier(ownerToken)
    const reset = await call(
      'POST',
      `/api/users/${cashier.id}/password`,
      { newPassword: 'Brand-new-pass-1' },
      ownerToken,
    )
    expect(reset.status).toBe(200)
    expect((await call('GET', '/api/me', undefined, cashier.token)).status).toBe(401)
    const login = await call('POST', '/api/auth/login', {
      username: 'ana',
      password: 'Brand-new-pass-1',
      ...ipad,
    })
    expect(login.status).toBe(200)
  })

  it('lets a user change their own password', async () => {
    const token = await setupOwner()
    const wrong = await call(
      'POST',
      '/api/me/password',
      { currentPassword: 'nope-nope-1', newPassword: 'Another-pass-1' },
      token,
    )
    expect(wrong.status).toBe(401)
    const ok = await call(
      'POST',
      '/api/me/password',
      { currentPassword: 'Maria-pass-1', newPassword: 'Another-pass-1' },
      token,
    )
    expect(ok.status).toBe(200)
    expect((await call('GET', '/api/me', undefined, token)).status).toBe(200)
    const old = await call('POST', '/api/auth/login', {
      username: 'maria',
      password: 'Maria-pass-1',
      ...ipad,
    })
    expect(old.status).toBe(401)
  })

  it('answers 409 for a taken username', async () => {
    const token = await setupOwner()
    const res = await call(
      'POST',
      '/api/users',
      { username: 'MARIA', displayName: 'x', password: 'Long-enough-1' },
      token,
    )
    expect(res.status).toBe(409)
  })
})

describe('bad requests', () => {
  it('rejects invalid JSON, a missing field and an oversized body', async () => {
    expect((await call('POST', '/api/auth/login', '{not json')).status).toBe(400)
    const missing = await call('POST', '/api/auth/login', { username: 'maria' })
    expect(missing).toMatchObject({ status: 400, body: { error: { code: 'invalid_request' } } })
    const huge = await call('POST', '/api/auth/login', {
      username: 'x'.repeat(20_000),
      password: 'y',
      ...ipad,
    })
    expect(huge).toMatchObject({ status: 413, body: { error: { code: 'too_large' } } })
  })

  it('never puts a password or hash in any response (review focus 4)', async () => {
    const ownerToken = await setupOwner()
    await makeCashier(ownerToken)
    await call('GET', '/api/users', undefined, ownerToken)
    await call('GET', '/api/devices', undefined, ownerToken)
    await call('GET', '/api/me', undefined, ownerToken)
    const all = bodies.join('\n')
    expect(all).not.toMatch(/password_hash|passwordHash/i)
    expect(all).not.toContain('Maria-pass-1')
    expect(all).not.toContain('Ana-pass-123')
    expect(all).not.toContain('the-setup-code')
  })

  it('sends no-store on every answer', async () => {
    const res = await call('GET', '/api/auth/status')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})
