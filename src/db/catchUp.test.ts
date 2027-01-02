import { newId } from '../domain/ids'
import { productPayload } from '../test/fixtures'
import { catchUp } from './catchUp'
import { recordEvent } from './record'
import { openStoreDb } from './schema'

it('fills the tables once for records an older copy skipped', async () => {
  const db = openStoreDb('test-' + newId())
  await recordEvent(db, { type: 'product.saved', payload: productPayload(), userId: 'u1' })
  await db.products.clear() // as if the older copy had not known this type
  await catchUp(db)
  expect(await db.products.count()).toBe(1)
  await db.products.clear()
  await catchUp(db)
  expect(await db.products.count()).toBe(0)
  db.close()
})
