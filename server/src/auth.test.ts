import { createTestDb } from '../test/pgliteDb'
import { authenticate, login, logout, needsSetup, setupFirstOwner, type DeviceInfo } from './auth'
import type { Db } from './db'
import { ApiError } from './errors'
import { validatePassword, validateUsername } from './validation'

let db: Db
let close: () => Promise<void>
let reset: () => Promise<void>

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(() => reset())

const phone: DeviceInfo = { id: 'dev-phone', name: 'iPhone' }
const ipad: DeviceInfo = { id: 'dev-ipad', name: 'iPad' }
const maria = { username: 'Maria', displayName: 'Maria Santos', password: 'right-pass-1' }

const setup = () => setupFirstOwner(db, maria, phone)

async function apiError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (e) {
    if (e instanceof ApiError) return e
    throw e
  }
  throw new Error('expected an ApiError')
}

describe('first owner setup', () => {
  it('creates the owner, returns a working token, and only works once', async () => {
    expect(await needsSetup(db)).toBe(true)
    const session = await setup()
    expect(session.user).toMatchObject({
      username: 'Maria',
      role: 'owner',
      displayName: 'Maria Santos',
    })
    expect((await authenticate(db, session.token))?.user.id).toBe(session.user.id)
    expect(await needsSetup(db)).toBe(false)
    const second = await apiError(setupFirstOwner(db, { ...maria, username: 'other' }, phone))
    expect(second).toMatchObject({ status: 409, code: 'conflict' })
  })

  it('never stores the password or the token in plain text', async () => {
    const session = await setup()
    const [user] = await db.query(`select password_hash from users`)
    expect(String(user.password_hash)).toMatch(/^\$2/)
    expect(String(user.password_hash)).not.toContain('right-pass-1')
    const [row] = await db.query(`select token_hash from sessions`)
    expect(row.token_hash).not.toBe(session.token)
    expect(String(row.token_hash)).toHaveLength(64)
  })

  it('refuses a short password and a bad username', async () => {
    expect(() => validatePassword('1234567')).toThrow(ApiError)
    expect(() => validatePassword('12345678')).not.toThrow()
    expect(() => validateUsername('ab')).toThrow(ApiError)
    expect(() => validateUsername('bad name')).toThrow(ApiError)
    expect(() => validateUsername('maria.s-1_x')).not.toThrow()
    const e = await apiError(setupFirstOwner(db, { ...maria, password: 'short' }, phone))
    expect(e.status).toBe(400)
    expect(await needsSetup(db)).toBe(true)
  })
})

describe('login', () => {
  beforeEach(async () => {
    await setup()
  })

  it('works, ignoring the case of the username, and registers the device', async () => {
    const session = await login(db, { username: 'MARIA', password: 'right-pass-1' }, ipad)
    expect((await authenticate(db, session.token))?.deviceId).toBe('dev-ipad')
    const devices = await db.query(`select name from devices where id = 'dev-ipad'`)
    expect(devices[0].name).toBe('iPad')
  })

  it('gives the same answer for a wrong password and an unknown username (review focus 2)', async () => {
    const wrong = await apiError(login(db, { username: 'maria', password: 'nope-nope' }, ipad))
    const unknown = await apiError(login(db, { username: 'ghost', password: 'nope-nope' }, ipad))
    expect(wrong).toMatchObject({ status: 401, code: 'invalid_credentials' })
    expect(unknown.message).toBe(wrong.message)
    expect(unknown.code).toBe(wrong.code)
  })

  it('locks after five wrong passwords, then lets the right one in once the lock ends', async () => {
    for (let i = 0; i < 5; i++) {
      await apiError(login(db, { username: 'maria', password: 'wrong-pass' }, ipad))
    }
    const locked = await apiError(login(db, { username: 'maria', password: 'right-pass-1' }, ipad))
    expect(locked).toMatchObject({ status: 429, code: 'locked' })
    await db.query(`update users set locked_until = now() - interval '1 minute'`)
    await login(db, { username: 'maria', password: 'right-pass-1' }, ipad)
    const [user] = await db.query(`select failed_logins, locked_until from users`)
    expect(user.failed_logins).toBe(0)
    expect(user.locked_until).toBeNull()
  })

  it('counts a success as a fresh start', async () => {
    for (let i = 0; i < 4; i++) {
      await apiError(login(db, { username: 'maria', password: 'wrong-pass' }, ipad))
    }
    await login(db, { username: 'maria', password: 'right-pass-1' }, ipad)
    await apiError(login(db, { username: 'maria', password: 'wrong-pass' }, ipad))
    await login(db, { username: 'maria', password: 'right-pass-1' }, ipad)
  })

  it('refuses a deactivated user and stops her old tokens (review focus 5)', async () => {
    const session = await login(db, { username: 'maria', password: 'right-pass-1' }, ipad)
    await db.query(`update users set active = false`)
    expect(await authenticate(db, session.token)).toBeNull()
    const e = await apiError(login(db, { username: 'maria', password: 'right-pass-1' }, ipad))
    expect(e.code).toBe('invalid_credentials')
  })

  it('refuses a revoked device and stops tokens on a device revoked later (review focus 5)', async () => {
    const session = await login(db, { username: 'maria', password: 'right-pass-1' }, ipad)
    await db.query(`update devices set revoked = true where id = 'dev-ipad'`)
    expect(await authenticate(db, session.token)).toBeNull()
    const e = await apiError(login(db, { username: 'maria', password: 'right-pass-1' }, ipad))
    expect(e).toMatchObject({ status: 403, code: 'device_revoked' })
  })
})

describe('tokens', () => {
  it('stop working when expired or after logout, and logout can repeat', async () => {
    const session = await setup()
    expect(await authenticate(db, 'not-a-real-token')).toBeNull()
    await db.query(`update sessions set expires_at = now() - interval '1 day'`)
    expect(await authenticate(db, session.token)).toBeNull()

    const fresh = await login(db, { username: 'maria', password: 'right-pass-1' }, phone)
    expect(await authenticate(db, fresh.token)).not.toBeNull()
    await logout(db, fresh.token)
    expect(await authenticate(db, fresh.token)).toBeNull()
    await expect(logout(db, fresh.token)).resolves.toBeUndefined()
  })

  it('keeps each device on its own session', async () => {
    await setup()
    const a = await login(db, { username: 'maria', password: 'right-pass-1' }, phone)
    const b = await login(db, { username: 'maria', password: 'right-pass-1' }, ipad)
    await logout(db, a.token)
    expect(await authenticate(db, a.token)).toBeNull()
    expect((await authenticate(db, b.token))?.deviceId).toBe('dev-ipad')
  })
})
