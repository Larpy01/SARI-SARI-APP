import { createTestDb } from '../test/pgliteDb'
import { authenticate, login, setupFirstOwner, type DeviceInfo } from './auth'
import type { Db } from './db'
import { ApiError } from './errors'
import { listAccounts, recoverAccount } from './recovery'
import { createCashier, setActive } from './users'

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

async function seed() {
  const owner = await setupFirstOwner(
    db,
    { username: 'maria', displayName: 'Maria Santos', password: 'maria-pass-1' },
    phone,
  )
  const ana = await createCashier(db, {
    username: 'ana',
    displayName: 'Ana Reyes',
    password: 'ana-pass-123',
  })
  return { owner, ana }
}

async function apiError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (e) {
    if (e instanceof ApiError) return e
    throw e
  }
  throw new Error('expected an ApiError')
}

describe('listAccounts', () => {
  it('shows every account with its role, whether it is active and whether it is locked', async () => {
    const { ana, owner } = await seed()
    await setActive(db, owner.user.id, ana.id, false)
    await db.query(
      `update users set locked_until = now() + interval '10 minutes' where username = 'maria'`,
    )
    const accounts = await listAccounts(db)
    expect(accounts).toEqual([
      { username: 'maria', displayName: 'Maria Santos', role: 'owner', active: true, locked: true },
      { username: 'ana', displayName: 'Ana Reyes', role: 'cashier', active: false, locked: false },
    ])
  })

  it('is empty before the first owner exists', async () => {
    expect(await listAccounts(db)).toEqual([])
  })
})

describe('recoverAccount', () => {
  it('sets a new password, ignoring the case of the username', async () => {
    await seed()
    const result = await recoverAccount(db, 'MARIA', 'a-new-password-1')
    expect(result).toMatchObject({ username: 'maria', role: 'owner' })
    await apiError(login(db, { username: 'maria', password: 'maria-pass-1' }, ipad))
    const session = await login(db, { username: 'maria', password: 'a-new-password-1' }, ipad)
    expect(session.user.role).toBe('owner')
  })

  it('clears a lock, reactivates the account and signs it out everywhere', async () => {
    const { owner, ana } = await seed()
    const oldToken = owner.token
    for (let i = 0; i < 5; i++) {
      await apiError(login(db, { username: 'maria', password: 'wrong-pass' }, ipad))
    }
    await apiError(login(db, { username: 'maria', password: 'maria-pass-1' }, ipad)) // locked
    await db.query(`update users set active = false where id = $1::uuid`, [ana.id])
    await recoverAccount(db, 'maria', 'a-new-password-1')
    expect(await authenticate(db, oldToken)).toBeNull()
    await login(db, { username: 'maria', password: 'a-new-password-1' }, ipad)
    await recoverAccount(db, 'ana', 'another-new-pass-1')
    await login(db, { username: 'ana', password: 'another-new-pass-1' }, ipad)
  })

  it('leaves every other account alone', async () => {
    await seed()
    await recoverAccount(db, 'maria', 'a-new-password-1')
    await login(db, { username: 'ana', password: 'ana-pass-123' }, ipad)
  })

  it('refuses an unknown username and a short password, and changes nothing', async () => {
    await seed()
    expect((await apiError(recoverAccount(db, 'ghost', 'a-new-password-1'))).status).toBe(404)
    expect((await apiError(recoverAccount(db, 'maria', 'short'))).status).toBe(400)
    await login(db, { username: 'maria', password: 'maria-pass-1' }, ipad)
  })
})
