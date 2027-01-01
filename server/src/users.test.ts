import { createTestDb } from '../test/pgliteDb'
import { authenticate, login, setupFirstOwner, type DeviceInfo, type Session } from './auth'
import type { Db } from './db'
import { ApiError } from './errors'
import { changeOwnPassword, createCashier, listUsers, resetPassword, setActive } from './users'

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
const newCashier = { username: 'Ana', displayName: 'Ana Reyes', password: 'Ana-pass-123' }

let owner: Session
beforeEach(async () => {
  owner = await setupFirstOwner(
    db,
    { username: 'maria', displayName: 'Maria Santos', password: 'Maria-pass-1' },
    phone,
  )
})

async function apiError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (e) {
    if (e instanceof ApiError) return e
    throw e
  }
  throw new Error('expected an ApiError')
}

describe('createCashier and listUsers', () => {
  it('makes an active cashier who can sign in', async () => {
    const created = await createCashier(db, newCashier)
    expect(created).toMatchObject({ username: 'Ana', role: 'cashier', active: true })
    const session = await login(db, { username: 'ana', password: 'Ana-pass-123' }, ipad)
    expect(session.user.role).toBe('cashier')
  })

  it('refuses a username that exists, ignoring case', async () => {
    await createCashier(db, newCashier)
    const e = await apiError(createCashier(db, { ...newCashier, username: 'ANA' }))
    expect(e).toMatchObject({ status: 409, code: 'conflict' })
    const e2 = await apiError(createCashier(db, { ...newCashier, username: 'Maria' }))
    expect(e2.status).toBe(409)
  })

  it('checks the username, name and password', async () => {
    expect((await apiError(createCashier(db, { ...newCashier, username: 'a' }))).status).toBe(400)
    expect((await apiError(createCashier(db, { ...newCashier, password: 'short' }))).status).toBe(
      400,
    )
    expect((await apiError(createCashier(db, { ...newCashier, displayName: ' ' }))).status).toBe(
      400,
    )
  })

  it('lists users without any password field', async () => {
    await createCashier(db, newCashier)
    const users = await listUsers(db)
    expect(users.map((u) => u.username)).toEqual(['maria', 'Ana'])
    expect(JSON.stringify(users)).not.toMatch(/password|hash/i)
    expect(users[0]).toMatchObject({ role: 'owner', active: true })
    expect(users[0].lastLoginAt).not.toBeNull()
    expect(users[1].lastLoginAt).toBeNull()
  })
})

describe('resetPassword', () => {
  it('replaces the password, clears a lock and cuts old sessions (review focus 5)', async () => {
    await createCashier(db, newCashier)
    const old = await login(db, { username: 'ana', password: 'Ana-pass-123' }, ipad)
    const [ana] = (await listUsers(db)).filter((u) => u.username === 'Ana')
    await db.query(
      `update users set locked_until = now() + interval '10 minutes', failed_logins = 5`,
    )
    await resetPassword(db, ana.id, 'Brand-new-pass-1')
    expect(await authenticate(db, old.token)).toBeNull()
    await apiError(login(db, { username: 'ana', password: 'Ana-pass-123' }, ipad))
    const fresh = await login(db, { username: 'ana', password: 'Brand-new-pass-1' }, ipad)
    expect(fresh.user.username).toBe('Ana')
  })

  it('refuses a short password and an unknown user', async () => {
    const [maria] = await listUsers(db)
    expect((await apiError(resetPassword(db, maria.id, 'short'))).status).toBe(400)
    const e = await apiError(
      resetPassword(db, '00000000-0000-0000-0000-000000000000', 'Long-enough-1'),
    )
    expect(e.status).toBe(404)
  })
})

describe('changeOwnPassword', () => {
  it('needs the right current password and changes nothing otherwise', async () => {
    const e = await apiError(
      changeOwnPassword(db, owner.user.id, 'wrong-current', 'Another-pass-1', 'whatever'),
    )
    expect(e).toMatchObject({ status: 401, code: 'invalid_credentials' })
    await login(db, { username: 'maria', password: 'Maria-pass-1' }, phone)
  })

  it('keeps the calling session and ends the user’s other sessions', async () => {
    const other = await login(db, { username: 'maria', password: 'Maria-pass-1' }, ipad)
    const caller = await authenticate(db, owner.token)
    await changeOwnPassword(db, owner.user.id, 'Maria-pass-1', 'Another-pass-1', caller!.tokenHash)
    expect(await authenticate(db, owner.token)).not.toBeNull()
    expect(await authenticate(db, other.token)).toBeNull()
    await apiError(login(db, { username: 'maria', password: 'Maria-pass-1' }, ipad))
    await login(db, { username: 'maria', password: 'Another-pass-1' }, ipad)
  })

  it('refuses a short new password', async () => {
    const e = await apiError(changeOwnPassword(db, owner.user.id, 'Maria-pass-1', 'short', 'x'))
    expect(e.status).toBe(400)
  })
})

describe('setActive', () => {
  it('stops a deactivated cashier at once and lets her back when reactivated', async () => {
    const created = await createCashier(db, newCashier)
    const session = await login(db, { username: 'ana', password: 'Ana-pass-123' }, ipad)
    await setActive(db, owner.user.id, created.id, false)
    expect(await authenticate(db, session.token)).toBeNull()
    await apiError(login(db, { username: 'ana', password: 'Ana-pass-123' }, ipad))
    await setActive(db, owner.user.id, created.id, true)
    await login(db, { username: 'ana', password: 'Ana-pass-123' }, ipad)
  })

  it('never lets anyone deactivate themselves (review focus 3)', async () => {
    const e = await apiError(setActive(db, owner.user.id, owner.user.id, false))
    expect(e.status).toBe(400)
  })

  it('never removes the last active owner (review focus 3)', async () => {
    const created = await createCashier(db, newCashier)
    const e = await apiError(setActive(db, created.id, owner.user.id, false))
    expect(e).toMatchObject({ status: 409, code: 'conflict' })
    const [maria] = await listUsers(db)
    expect(maria.active).toBe(true)
  })

  it('allows deactivating an owner when another active owner exists', async () => {
    await db.query(
      `insert into users (username, display_name, password_hash, role)
       values ('second', 'Second Owner', crypt('second-pass-1', gen_salt('bf', 10)), 'owner')`,
    )
    const second = (await listUsers(db)).find((u) => u.username === 'second')!
    await setActive(db, second.id, owner.user.id, false)
    expect((await listUsers(db)).find((u) => u.username === 'maria')?.active).toBe(false)
  })

  it('answers 404 for an unknown user', async () => {
    const e = await apiError(
      setActive(db, owner.user.id, '00000000-0000-0000-0000-000000000000', false),
    )
    expect(e.status).toBe(404)
  })
})
