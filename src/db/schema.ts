import Dexie, { type Table } from 'dexie'
import type { ProductSavedPayload, SaleLine, SalePayment, StoreEvent } from '../domain/events'

/** The current product, built from product.saved events. */
export interface ProductRow extends ProductSavedPayload {
  updatedAt: string
}

/** Signed stock in pieces. Below zero means the count is wrong (Stock mismatch). */
export interface StockRow {
  productId: string
  pieces: number
}

export interface SaleRow {
  id: string
  receiptNo: string
  lines: SaleLine[]
  totalCentavos: number
  payment: SalePayment
  recordedAt: string
  businessDay: string
  userId: string
  voidedAt: string | null
  voidReason: string | null
}

export interface PhotoRow {
  id: string
  blob: Blob
  bytes: number
  createdAt: string
}

export interface KeyValueRow {
  key: string
  value: unknown
}

export class StoreDb extends Dexie {
  events!: Table<StoreEvent, string>
  products!: Table<ProductRow, string>
  photos!: Table<PhotoRow, string>
  stock!: Table<StockRow, string>
  sales!: Table<SaleRow, string>
  settings!: Table<KeyValueRow, string>
  meta!: Table<KeyValueRow, string>

  constructor(name: string) {
    super(name)
    this.version(1).stores({
      events: '&id, deviceSeq, serverSeq, syncState',
      products: '&productId, name',
      photos: '&id',
      stock: '&productId',
      sales: '&id, businessDay, voidedAt',
      settings: '&key',
      meta: '&key',
    })
  }
}

export function openStoreDb(name = 'sarisari'): StoreDb {
  return new StoreDb(name)
}
