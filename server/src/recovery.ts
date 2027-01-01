import type { Role } from '../../src/domain/permissions'
import type { Db } from './db'
import { ApiError } from './errors'
import { validatePassword } from './validation'

export interface AccountOverview {
  username: string
  displayName: string
  role: Role
  active: boolean
  locked: boolean
}

/** Every account, for the owner who has forgotten which username they chose. */
export async function listAccounts(db: Db): Promise<AccountOverview[]> {
  const rows = await db.query(
    `select username::text as username, display_name, role, active,
            (locked_until is not null and locked_until > now()) as locked
     from users order by created_at, username`,
  )
  return rows.map((r) => ({
    username: String(r.username),
    displayName: String(r.display_name),
    role: r.role as Role,
    active: r.active === true,
    locked: r.locked === true,
  }))
}

/**
 * Sets a new password straight in the database, for someone locked out of their own account.
 * Also clears a lock, switches a deactivated account back on, and signs the account out everywhere.
 * Used only by the recovery script on the owner's own computer, never by the API.
 */
export async function recoverAccount(
  db: Db,
  username: string,
  newPassword: string,
): Promise<{ username: string; displayName: string; role: Role }> {
  validatePassword(newPassword, username)
  const found = await db.query(
    `select id, username::text as username, display_name, role from users where username = $1`,
    [username],
  )
  if (found.length === 0) throw new ApiError(404, 'not_found', 'No account has that username')
  const user = found[0]
  await db.batch([
    {
      text: `update users
             set password_hash = crypt($2, gen_salt('bf', 10)),
                 failed_logins = 0, locked_until = null, active = true
             where id = $1::uuid`,
      params: [String(user.id), newPassword],
    },
    {
      text: `update sessions set revoked = true where user_id = $1::uuid`,
      params: [String(user.id)],
    },
  ])
  return {
    username: String(user.username),
    displayName: String(user.display_name),
    role: user.role as Role,
  }
}
