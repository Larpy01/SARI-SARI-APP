import type { Db } from './db'
import { ApiError } from './errors'

export const MAX_PHOTO_BYTES = 300_000
const MAX_BASE64_CHARS = 420_000

/** Stores a photo sent as base64. The database decodes it. An id that exists is left alone. */
export async function putPhoto(db: Db, userId: string, id: string, base64: string): Promise<void> {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) {
    throw new ApiError(400, 'invalid_request', 'That photo id is not valid')
  }
  const tooLarge = () => new ApiError(413, 'too_large', 'The photo is too large')
  if (base64.length > MAX_BASE64_CHARS) throw tooLarge()
  if (!base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
    throw new ApiError(400, 'invalid_request', 'The photo data is not valid')
  }
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  if ((base64.length / 4) * 3 - padding > MAX_PHOTO_BYTES) throw tooLarge()
  await db.query(
    `insert into photos (id, uploaded_by, bytes, data)
     values ($1, $2::uuid, octet_length(decode($3, 'base64')), decode($3, 'base64'))
     on conflict (id) do nothing`,
    [id, userId, base64],
  )
}

export async function getPhoto(
  db: Db,
  id: string,
): Promise<{ data: string; bytes: number } | null> {
  // Postgres wraps base64 into lines, so the breaks are taken out.
  const [row] = await db.query(
    `select translate(encode(data, 'base64'), E'\n', '') as data, bytes from photos where id = $1`,
    [id],
  )
  return row ? { data: String(row.data), bytes: Number(row.bytes) } : null
}
