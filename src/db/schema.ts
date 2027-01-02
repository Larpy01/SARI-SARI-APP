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

export type Account = 'drawer' | 'gcash' | 'maya' | 'load'

/** One change to a money account, in centavos. */
export interface MoneyRow {
  eventId: string
  line: number
  account: Account
  delta: number
  at: string
  /** Set on a sale's own rows, so a void can take them back. */
  saleId?: string
  isVoid?: boolean
}

/** One change to what a customer owes. */
export interface UtangRow {
  eventId: string
  line: number
  customerId: string
  delta: number
  at: string
  saleId?: string
  isVoid?: boolean
}

/** The newest count of a money account. Movements up to `at` are part of it. */
export interface CountRow {
  account: Account
  countedCentavos: number
  at: string
  countId: string
}

export interface CustomerRow {
  customerId: string
  name: string
  phone?: string
  creditLimitCentavos: number | null
  active: boolean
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
  customers!: Table<CustomerRow, string>
  utang!: Table<UtangRow, [string, number]>
  money!: Table<MoneyRow, [string, number]>
  counts!: Table<CountRow, string>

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
    this.version(3).stores({
      customers: '&customerId',
      utang: '[eventId+line], customerId, saleId',
      money: '[eventId+line], account, saleId',
      counts: '&account',
    })
  }
}

export function openStoreDb(name = 'sarisari'): StoreDb {
  return new StoreDb(name)
}
