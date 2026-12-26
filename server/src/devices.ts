import { iso, type Db } from './db'
import { ApiError } from './errors'

export interface DeviceSummary {
  id: string
  name: string
  revoked: boolean
  firstSeen: string
  lastSeen: string | null
  lastUser: string | null
}

const notFound = () => new ApiError(404, 'not_found', 'No such device')

export async function listDevices(db: Db): Promise<DeviceSummary[]> {
  const rows = await db.query(
    `select d.id, d.name, d.revoked, ${iso('d.first_seen')} as first_seen,
            ${iso('d.last_seen')} as last_seen, u.display_name as last_user
     from devices d left join users u on u.id = d.last_user_id
     order by coalesce(d.last_seen, d.first_seen) desc`,
  )
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    revoked: r.revoked === true,
    firstSeen: String(r.first_seen),
    lastSeen: r.last_seen == null ? null : String(r.last_seen),
    lastUser: r.last_user == null ? null : String(r.last_user),
  }))
}

/** Blocks the device and ends every session on it. */
export async function revokeDevice(db: Db, deviceId: string): Promise<void> {
  const [updated] = await db.batch([
    { text: `update devices set revoked = true where id = $1 returning id`, params: [deviceId] },
    { text: `update sessions set revoked = true where device_id = $1`, params: [deviceId] },
  ])
  if (updated.length === 0) throw notFound()
}

export async function restoreDevice(db: Db, deviceId: string): Promise<void> {
  const rows = await db.query(`update devices set revoked = false where id = $1 returning id`, [
    deviceId,
  ])
  if (rows.length === 0) throw notFound()
}
