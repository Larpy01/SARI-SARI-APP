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
  /** When the newest count happened, and its event id. Older movements are part of it. */
  countedAt?: string
  countId?: string
}

/** One change to stock: a delivery, a sold or returned line, or an old-style adjustment. */
export interface MovementRow {
  eventId: string
  line: number
  productId: string
  delta: number
  at: string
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
  /** Whether the voided items went back into stock. */
  voidReturned?: boolean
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
  movements!: Table<MovementRow, [string, number]>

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
    this.version(2).stores({ movements: '[eventId+line], productId' })
  }
}

export function openStoreDb(name = 'sarisari'): StoreDb {
  return new StoreDb(name)
}
