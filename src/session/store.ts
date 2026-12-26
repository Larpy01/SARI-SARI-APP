import type { StoreDb } from '../db/schema'
import type { Session } from '../api/types'

const KEY = 'session'

/** The signed-in person, kept on the device so the app opens without internet. */
export async function loadSession(db: StoreDb): Promise<Session | null> {
  const row = await db.meta.get(KEY)
  return (row?.value as Session | undefined) ?? null
}

export async function saveSession(db: StoreDb, session: Session): Promise<void> {
  await db.meta.put({ key: KEY, value: session })
}

/** Removes only the sign-in. Products, stock, sales and events are never touched. */
export async function clearSession(db: StoreDb): Promise<void> {
  await db.meta.delete(KEY)
}
