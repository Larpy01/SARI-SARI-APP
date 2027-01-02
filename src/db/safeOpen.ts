import { t } from '../i18n/t'
import { catchUp } from './catchUp'
import { openStoreDb, type StoreDb } from './schema'

export type OpenResult = { ok: true; db: StoreDb } | { ok: false; message: string }

/** Opens the store data, or says what went wrong in words the owner can read. Never throws. */
export async function openStoreDbSafely(
  open: () => StoreDb = () => openStoreDb(),
): Promise<OpenResult> {
  try {
    const db = open()
    await db.open()
    // A damaged record must not keep the store from opening; the tables stay as they were.
    await catchUp(db).catch(() => {})
    return { ok: true, db }
  } catch {
    return { ok: false, message: t('storage.cannotOpen') }
  }
}

/** Asks the browser not to clear the store data when space runs low. False when it says no or cannot say. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
