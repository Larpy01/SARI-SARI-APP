import type { StoreDb } from './schema'

/** Every table that is filled from events. They can be emptied and rebuilt at any time. */
export const storeTables = (db: StoreDb) => [
  db.products,
  db.stock,
  db.movements,
  db.sales,
  db.settings,
  db.customers,
  db.utang,
  db.money,
  db.counts,
]
