import type { Role } from '../../src/domain/permissions'
import { iso, type Db } from './db'
import { ApiError } from './errors'
import { validateDisplayName, validatePassword, validateUsername } from './validation'

export interface UserSummary {
  id: string
  username: string
  displayName: string
  role: Role
  active: boolean
  createdAt: string
  lastLoginAt: string | null
}

const summaryColumns = `id, username::text as username, display_name, role, active,
  ${iso('created_at')} as created_at, ${iso('last_login_at')} as last_login_at`

function toSummary(row: Record<string, unknown>): UserSummary {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role as Role,
    active: row.active === true,
    createdAt: String(row.created_at),
    lastLoginAt: row.last_login_at == null ? null : String(row.last_login_at),
  }
}

const notFound = () => new ApiError(404, 'not_found', 'No such user')

export async function listUsers(db: Db): Promise<UserSummary[]> {
  const rows = await db.query(`select ${summaryColumns} from users order by created_at, username`)
  return rows.map(toSummary)
}

export async function createCashier(
  db: Db,
  input: { username: string; displayName: string; password: string },
): Promise<UserSummary> {
  validateUsername(input.username)
  validateDisplayName(input.displayName)
  validatePassword(input.password)
  const rows = await db.query(
    `insert into users (username, display_name, password_hash, role)
     values ($1::text, $2::text, crypt($3, gen_salt('bf', 10)), 'cashier')
     on conflict (username) do nothing
     returning ${summaryColumns}`,
    [input.username, input.displayName.trim(), input.password],
  )
  if (rows.length === 0) throw new ApiError(409, 'conflict', 'That username is already taken')
  return toSummary(rows[0])
}

/** Sets a new password, clears any lock, and signs the user out everywhere. */
export async function resetPassword(db: Db, userId: string, newPassword: string): Promise<void> {
  validatePassword(newPassword)
  const [updated] = await db.batch([
    {
      text: `update users
             set password_hash = crypt($2, gen_salt('bf', 10)), failed_logins = 0, locked_until = null
             where id = $1::uuid returning id`,
      params: [userId, newPassword],
    },
    { text: `update sessions set revoked = true where user_id = $1::uuid`, params: [userId] },
  ])
  if (updated.length === 0) throw notFound()
}

/** The user changes their own password. Their current session stays; every other one ends. */
export async function changeOwnPassword(
  db: Db,
  userId: string,
  current: string,
  next: string,
  keepTokenHash: string,
): Promise<void> {
  validatePassword(next)
  const rows = await db.query(
    `select (password_hash = crypt($2, password_hash)) as ok from users where id = $1::uuid`,
    [userId, current],
  )
  if (rows[0]?.ok !== true) {
    throw new ApiError(401, 'invalid_credentials', 'The current password is wrong')
  }
  await db.batch([
    {
      text: `update users set password_hash = crypt($2, gen_salt('bf', 10)) where id = $1::uuid`,
      params: [userId, next],
    },
    {
      text: `update sessions set revoked = true where user_id = $1::uuid and token_hash <> $2`,
      params: [userId, keepTokenHash],
    },
  ])
}

export async function setActive(
  db: Db,
  actorId: string,
  userId: string,
  active: boolean,
): Promise<void> {
  if (!active && actorId === userId) {
    throw new ApiError(400, 'invalid_request', 'You cannot deactivate yourself')
  }
  const rows = await db.query(`select role from users where id = $1::uuid`, [userId])
  if (rows.length === 0) throw notFound()
  if (!active && rows[0].role === 'owner') {
    const others = await db.query(
      `select count(*)::int as n from users where role = 'owner' and active and id <> $1::uuid`,
      [userId],
    )
    if (others[0].n === 0) {
      throw new ApiError(409, 'conflict', 'There must be at least one active owner')
    }
  }
  await db.batch([
    { text: `update users set active = $2 where id = $1::uuid`, params: [userId, active] },
    ...(active
      ? []
      : [
          { text: `update sessions set revoked = true where user_id = $1::uuid`, params: [userId] },
        ]),
  ])
}
