import { recordEvent } from '../db/record'
import { availablePieces } from '../db/projections'
import { ensureDevice } from '../db/eventStore'
import type { SaleRow, StoreDb } from '../db/schema'
import type { SaleCreatedPayload, SaleLine, SellOption } from '../domain/events'
import { newId } from '../domain/ids'
import { can, type Permission, type Role } from '../domain/permissions'
import { changesPrices } from '../domain/pricing'
import { receiptNumber } from '../domain/receipt'
import { businessDay } from '../domain/time'
import { InsufficientStockError, PermissionError } from './errors'

export { InsufficientStockError, PermissionError } from './errors'

export interface Ctx {
  db: StoreDb
  user: { id: string; role: Role }
}

export interface ProductInput {
  productId?: string
  name: string
  brand?: string
  category?: string
  barcodes: string[]
  sellOptions: SellOption[]
  costCentavos: number | null
  reorderLevel: number
  ageRestricted: boolean
  active: boolean
  photoId: string | null
}

export interface CartLine {
  productId: string
  optionId: string
  qty: number
}

export type PaymentInput =
  | { method: 'cash'; tenderedCentavos: number }
  | { method: 'online'; wallet: 'gcash' | 'maya' | 'other'; reference: string }

export interface CheckoutResult {
  saleId: string
  receiptNo: string
  changeCentavos: number
}

export type AdjustReason = 'count' | 'damaged' | 'expired' | 'other'

function requirePermission(ctx: Ctx, permission: Permission): void {
  if (!can(ctx.user.role, permission)) throw new PermissionError()
}

const allTables = (db: StoreDb) => [
  db.events,
  db.meta,
  db.products,
  db.stock,
  db.movements,
  db.sales,
  db.settings,
]

export async function saveProduct(ctx: Ctx, input: ProductInput): Promise<string> {
  requirePermission(ctx, 'product.add')
  const productId = input.productId ?? newId()
  const existing = await ctx.db.products.get(productId)
  if (existing && changesPrices(existing, input)) requirePermission(ctx, 'product.price')
  await recordEvent(ctx.db, {
    type: 'product.saved',
    payload: { ...input, productId },
    userId: ctx.user.id,
  })
  return productId
}

export async function receiveStock(ctx: Ctx, productId: string, pieces: number): Promise<void> {
  requirePermission(ctx, 'stock.receive')
  if (!(await ctx.db.products.get(productId))) throw new Error('Unknown product')
  await recordEvent(ctx.db, {
    type: 'stock.received',
    payload: { productId, pieces },
    userId: ctx.user.id,
  })
}

/**
 * Records the number counted. It is recorded even when it matches what this device shows,
 * because another device may hold sales that have not been sent yet.
 */
export async function adjustStock(
  ctx: Ctx,
  productId: string,
  countedPieces: number,
  reason: AdjustReason,
): Promise<void> {
  requirePermission(ctx, 'stock.adjust')
  if (!Number.isInteger(countedPieces) || countedPieces < 0) throw new RangeError('Invalid count')
  await recordEvent(ctx.db, {
    type: 'stock.counted',
    payload: { productId, countedPieces, reason },
    userId: ctx.user.id,
  })
}

export async function getAllowSellAtZero(db: StoreDb): Promise<boolean> {
  const row = await db.settings.get('allowSellAtZero')
  return row ? row.value === true : true
}

export async function setAllowSellAtZero(ctx: Ctx, value: boolean): Promise<void> {
  requirePermission(ctx, 'settings.manage')
  await recordEvent(ctx.db, {
    type: 'settings.changed',
    payload: { key: 'allowSellAtZero', value },
    userId: ctx.user.id,
  })
}

function changeFor(sale: SaleCreatedPayload): number {
  const p = sale.payment
  return p.method === 'cash'
    ? Math.max(0, (p.tenderedCentavos ?? sale.totalCentavos) - sale.totalCentavos)
    : 0
}

/**
 * Records one sale. Prices and names come from the saved product, never from the screen.
 * `requestId` becomes the event id, so repeating a request returns the first result.
 */
export async function checkout(
  ctx: Ctx,
  args: { requestId: string; lines: CartLine[]; payment: PaymentInput },
): Promise<CheckoutResult> {
  requirePermission(ctx, 'sale.create')
  const { db } = ctx
  return db.transaction('rw', allTables(db), async () => {
    const repeat = await db.events.get(args.requestId)
    if (repeat) {
      const first = repeat.payload as SaleCreatedPayload
      return { saleId: first.saleId, receiptNo: first.receiptNo, changeCentavos: changeFor(first) }
    }
    if (args.lines.length === 0) throw new Error('The cart is empty')

    const lines: SaleLine[] = []
    const piecesNeeded = new Map<string, number>()
    for (const cartLine of args.lines) {
      if (!Number.isInteger(cartLine.qty) || cartLine.qty < 1)
        throw new RangeError('Invalid quantity')
      const product = await db.products.get(cartLine.productId)
      if (!product || !product.active) throw new Error('Unknown product')
      const option = product.sellOptions.find((o) => o.id === cartLine.optionId)
      if (!option) throw new Error('Unknown sell option')
      lines.push({
        productId: product.productId,
        optionId: option.id,
        name: product.name,
        label: option.label,
        pieces: option.pieces,
        qty: cartLine.qty,
        unitPriceCentavos: option.priceCentavos,
      })
      piecesNeeded.set(
        product.productId,
        (piecesNeeded.get(product.productId) ?? 0) + option.pieces * cartLine.qty,
      )
    }

    if (!(await getAllowSellAtZero(db))) {
      for (const [productId, needed] of piecesNeeded) {
        const available = availablePieces(await db.stock.get(productId))
        if (needed > available) throw new InsufficientStockError(productId, available)
      }
    }

    const totalCentavos = lines.reduce((sum, l) => sum + l.qty * l.unitPriceCentavos, 0)
    let payment: SaleCreatedPayload['payment']
    if (args.payment.method === 'cash') {
      if (args.payment.tenderedCentavos < totalCentavos)
        throw new Error('Cash is less than the total')
      payment = { method: 'cash', tenderedCentavos: args.payment.tenderedCentavos }
    } else {
      const reference = args.payment.reference.trim()
      if (!reference) throw new Error('A reference number is required')
      payment = { method: 'online', wallet: args.payment.wallet, reference }
    }

    const { deviceCode } = await ensureDevice(db)
    const day = businessDay(new Date().toISOString())
    const sequence =
      (await db.sales
        .where('businessDay')
        .equals(day)
        .filter((s) => s.receiptNo.startsWith(`${deviceCode}-`))
        .count()) + 1
    const payload: SaleCreatedPayload = {
      saleId: newId(),
      receiptNo: receiptNumber(deviceCode, day, sequence),
      lines,
      totalCentavos,
      payment,
    }
    await recordEvent(db, {
      id: args.requestId,
      type: 'sale.created',
      payload,
      userId: ctx.user.id,
    })
    return {
      saleId: payload.saleId,
      receiptNo: payload.receiptNo,
      changeCentavos: changeFor(payload),
    }
  })
}

/** True when a product in the sale had its stock counted after the sale was made. */
export async function countedSinceSale(db: StoreDb, sale: SaleRow): Promise<boolean> {
  const sold = new Set(sale.lines.map((l) => l.productId))
  const events = await db.events.toArray()
  return events.some((e) => {
    const isCount = e.type === 'stock.counted' || e.type === 'stock.adjusted'
    if (!isCount || e.occurredAt <= sale.recordedAt) return false
    const p = e.payload as { productId: string; reason: string }
    return p.reason === 'count' && sold.has(p.productId)
  })
}

/** Voids a sale. The items go back into stock only when `returned` is true. */
export async function voidSale(
  ctx: Ctx,
  saleId: string,
  reason: string,
  returned: boolean,
): Promise<void> {
  requirePermission(ctx, 'sale.void')
  const trimmed = reason.trim()
  if (!trimmed) throw new Error('A reason is required')
  const sale = await ctx.db.sales.get(saleId)
  if (!sale) throw new Error('Unknown sale')
  if (sale.voidedAt) return
  await recordEvent(ctx.db, {
    type: 'sale.voided',
    payload: { saleId, reason: trimmed, returned },
    userId: ctx.user.id,
  })
}
