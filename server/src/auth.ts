import type { Role } from '../../src/domain/permissions'
import { iso, type Db } from './db'
import { ApiError } from './errors'
import { validateDisplayName, validatePassword, validateUsername } from './validation'

export interface AuthUser {
  id: string
  username: string
  displayName: string
  role: Role
}

export interface DeviceInfo {
  id: string
  name: string
}

export interface Session {
  token: string
  expiresAt: string
  user: AuthUser
}

const LOCK_AFTER_FAILURES = 5
const LOCK_MINUTES = 15
const SESSION_DAYS = 90
// Stops two simultaneous first-owner requests from both succeeding.
const SETUP_LOCK_KEY = 7001

export async function sha256Hex(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

const invalidCredentials = () =>
  new ApiError(401, 'invalid_credentials', 'Wrong username or password')

function toUser(row: Record<string, unknown>): AuthUser {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role as Role,
  }
}

/** Registers the device, records the sign-in and makes a session, all together. */
async function createSession(db: Db, user: AuthUser, device: DeviceInfo): Promise<Session> {
  const token = newToken()
  const tokenHash = await sha256Hex(token)
  const [, sessionRows] = await db.batch([
    {
      text: `insert into devices (id, name, last_seen, last_user_id) values ($1, $2, now(), $3::uuid)
             on conflict (id) do update
             set name = excluded.name, last_seen = now(), last_user_id = excluded.last_user_id`,
      params: [device.id, device.name, user.id],
    },
    {
      text: `insert into sessions (token_hash, user_id, device_id, expires_at)
             values ($1, $2::uuid, $3, now() + make_interval(days => ${SESSION_DAYS}))
             returning ${iso('expires_at')} as expires_at`,
      params: [tokenHash, user.id, device.id],
    },
    {
      text: `update users set last_login_at = now(), failed_logins = 0, locked_until = null where id = $1::uuid`,
      params: [user.id],
    },
  ])
  return { token, expiresAt: String(sessionRows[0].expires_at), user }
}

export async function needsSetup(db: Db): Promise<boolean> {
  const rows = await db.query(`select exists (select 1 from users) as has_users`)
  return rows[0].has_users !== true
}

export async function setupFirstOwner(
  db: Db,
  input: { username: string; displayName: string; password: string },
  device: DeviceInfo,
): Promise<Session> {
  validateUsername(input.username)
  validateDisplayName(input.displayName)
  validatePassword(input.password, input.username)
  const [, created] = await db.batch([
    { text: `select pg_advisory_xact_lock(${SETUP_LOCK_KEY})` },
    {
      text: `insert into users (username, display_name, password_hash, role)
             select $1::text, $2::text, crypt($3, gen_salt('bf', 10)), 'owner'
             where not exists (select 1 from users)
             returning id, username::text as username, display_name, role`,
      params: [input.username, input.displayName.trim(), input.password],
    },
  ])
  if (created.length === 0) throw new ApiError(409, 'conflict', 'This store is already set up')
  return createSession(db, toUser(created[0]), device)
}

/**
 * Checks a password and counts the try in one statement, so many guesses sent at once cannot
 * all get in before the lock. Returns the user when the password is right, otherwise null.
 */
export async function tryPassword(
  db: Db,
  by: { username: string } | { id: string },
  password: string,
): Promise<Record<string, unknown> | null> {
  const where = 'id' in by ? 'id = $1::uuid' : 'username = $1'
  const who = 'id' in by ? by.id : by.username
  // A lock that has ended starts a new count.
  const tries = `case when locked_until is null then failed_logins + 1 else 1 end`
  const [row] = await db.query(
    `update users
     set failed_logins = ${tries},
         locked_until = case when ${tries} >= ${LOCK_AFTER_FAILURES}
                             then now() + make_interval(mins => ${LOCK_MINUTES}) end
     where ${where} and (locked_until is null or locked_until <= now())
     returning id, username::text as username, display_name, role, active,
               (password_hash = crypt($2, password_hash)) as password_ok`,
    [who, password],
  )
  if (!row) {
    const found = await db.query(`select 1 from users where ${where}`, [who])
    if (found.length > 0) {
      throw new ApiError(
        429,
        'locked',
        `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes.`,
      )
    }
    // Take as long as a real check, so timing does not show which usernames exist.
    await db.query(`select crypt($1, gen_salt('bf', 10))`, [password])
    return null
  }
  if (row.password_ok !== true || row.active !== true) return null
  await db.query(`update users set failed_logins = 0, locked_until = null where id = $1::uuid`, [
    String(row.id),
  ])
  return row
}

export async function login(
  db: Db,
  creds: { username: string; password: string },
  device: DeviceInfo,
): Promise<Session> {
  const row = await tryPassword(db, { username: creds.username }, creds.password)
  if (!row) throw invalidCredentials()
  const devices = await db.query(`select revoked from devices where id = $1`, [device.id])
  if (devices[0]?.revoked === true) {
    throw new ApiError(403, 'device_revoked', 'This device has been blocked by the owner')
  }
  return createSession(db, toUser(row), device)
}

export async function authenticate(
  db: Db,
  token: string,
): Promise<{ user: AuthUser; deviceId: string; tokenHash: string } | null> {
  const tokenHash = await sha256Hex(token)
  const rows = await db.query(
    `select u.id, u.username::text as username, u.display_name, u.role, s.device_id,
            (d.last_seen is null or d.last_seen < now() - interval '5 minutes') as stale
     from sessions s
     join users u on u.id = s.user_id
     join devices d on d.id = s.device_id
     where s.token_hash = $1 and not s.revoked and s.expires_at > now()
       and u.active and not d.revoked`,
    [tokenHash],
  )
  const row = rows[0]
  if (!row) return null
  const deviceId = String(row.device_id)
  if (row.stale === true)
    await db.query(`update devices set last_seen = now() where id = $1`, [deviceId])
  return { user: toUser(row), deviceId, tokenHash }
}

export async function logout(db: Db, token: string): Promise<void> {
  await db.query(`update sessions set revoked = true where token_hash = $1`, [
    await sha256Hex(token),
  ])
}
