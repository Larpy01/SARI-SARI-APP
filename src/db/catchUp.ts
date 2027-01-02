import { payloadSchemas } from '../domain/events'
import { rebuildProjections } from './projections'
import type { StoreDb } from './schema'

/**
 * Rebuilds the tables once after an update that knows more record types, so that anything
 * the older copy skipped shows up.
 */
export async function catchUp(db: StoreDb): Promise<void> {
  const known = Object.keys(payloadSchemas).sort().join()
  if ((await db.meta.get('knownTypes'))?.value === known) return
  await rebuildProjections(db)
  await db.meta.put({ key: 'knownTypes', value: known })
}
