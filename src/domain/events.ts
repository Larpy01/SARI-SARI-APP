import { z } from 'zod'

export type StoreEventType =
  | 'product.saved'
  | 'stock.received'
  | 'stock.adjusted'
  | 'stock.counted'
  | 'sale.created'
  | 'sale.voided'
  | 'settings.changed'
  | 'money.counted'
  | 'cash.withdrawn'
  | 'cash.entry'
  | 'load.sale'
  | 'load.topup'
  | 'customer.saved'
  | 'utang.payment'
  | 'fees.changed'
  | 'load.settings'

export interface StoreEvent {
  id: string
  deviceId: string
  userId: string
  deviceSeq: number
  type: StoreEventType
  payload: unknown
  occurredAt: string
  syncState: 'pending' | 'confirmed' | 'rejected'
  serverSeq?: number
  /** Why the server refused it. Only on rejected events. */
  rejectReason?: string
}

// Upper limits keep one absurd number from making the server refuse a whole push.
const MAX_PIECES = 1_000_000
const centavos = z.number().int().min(0).max(2_000_000_000)
const count = z.number().int().min(1).max(MAX_PIECES)
// Ids are indexed in the database, which cannot index very long text.
const id = z.string().min(1).max(100)

const sellOptionSchema = z.object({
  id,
  label: z.string().min(1),
  pieces: count,
  priceCentavos: centavos,
})

const saleLineSchema = z
  .object({
    productId: id,
    optionId: id,
    name: z.string().min(1),
    label: z.string().min(1),
    pieces: count,
    qty: count,
    unitPriceCentavos: centavos,
  })
  .refine((l) => l.pieces * l.qty <= MAX_PIECES, 'too many pieces in one line')

export type SellOption = z.infer<typeof sellOptionSchema>
export type SaleLine = z.infer<typeof saleLineSchema>

const productSaved = z.object({
  productId: id,
  name: z.string().trim().min(1),
  brand: z.string().optional(),
  category: z.string().optional(),
  barcodes: z.array(z.string()),
  sellOptions: z
    .array(sellOptionSchema)
    .min(1)
    .refine((o) => new Set(o.map((x) => x.id)).size === o.length, 'option ids must be different'),
  costCentavos: centavos.nullable(),
  reorderLevel: z.number().int().min(0).max(MAX_PIECES),
  ageRestricted: z.boolean(),
  active: z.boolean(),
  photoId: z.string().nullable(),
})

const stockReceived = z.object({ productId: id, pieces: count })

const stockAdjusted = z.object({
  productId: id,
  deltaPieces: z
    .number()
    .int()
    .min(-MAX_PIECES)
    .max(MAX_PIECES)
    .refine((n) => n !== 0, 'deltaPieces must not be 0'),
  reason: z.enum(['count', 'damaged', 'expired', 'other']),
})

// The number counted on the shelf, not a difference: two devices cannot subtract the same pieces.
const stockCounted = z.object({
  productId: id,
  countedPieces: z.number().int().min(0).max(MAX_PIECES),
  reason: z.enum(['count', 'damaged', 'expired', 'other']),
})

const payment = z.discriminatedUnion('method', [
  z.object({ method: z.literal('cash'), tenderedCentavos: centavos.optional() }),
  z.object({
    method: z.literal('online'),
    wallet: z.enum(['gcash', 'maya', 'other']),
    reference: z.string().trim().min(1),
  }),
  z.object({ method: z.literal('utang'), customerId: id }),
])

const saleCreated = z
  .object({
    saleId: id,
    receiptNo: z.string().min(1),
    lines: z.array(saleLineSchema).min(1),
    totalCentavos: centavos,
    payment,
  })
  .refine(
    (s) => s.totalCentavos === s.lines.reduce((sum, l) => sum + l.qty * l.unitPriceCentavos, 0),
    'total must equal the sum of the lines',
  )

// `returned` is missing on voids recorded before the question existed; those put the stock back.
const saleVoided = z.object({
  saleId: id,
  reason: z.string().trim().min(1),
  returned: z.boolean().default(true),
})

const settingsChanged = z.object({ key: z.literal('allowSellAtZero'), value: z.boolean() })

const account = z.enum(['drawer', 'gcash', 'maya', 'load'])
const wallet = z.enum(['gcash', 'maya', 'other'])
const amount = z.number().int().min(1).max(2_000_000_000)
const note = z.string().max(200).optional()

const moneyCounted = z.object({ account, countedCentavos: centavos })
const cashWithdrawn = z.object({
  entryId: id,
  who: z.string().trim().min(1).max(60),
  amountCentavos: amount,
  reason: z.enum(['allowance', 'supplier', 'personal', 'other']),
  note,
})
const cashEntry = z.object({
  entryId: id,
  direction: z.enum(['in', 'out']),
  wallet,
  amountCentavos: amount,
  feeCentavos: centavos,
  reference: z.string().trim().min(1).max(60),
})
const loadSale = z.object({
  entryId: id,
  network: z.string().trim().min(1).max(40),
  faceCentavos: amount,
  priceCentavos: centavos,
  costCentavos: centavos,
})
const loadTopup = z.object({
  entryId: id,
  faceCentavos: amount,
  paidCentavos: centavos,
  paidFrom: z.enum(['drawer', 'gcash', 'maya', 'outside']),
})
const customerSaved = z.object({
  customerId: id,
  name: z.string().trim().min(1).max(60),
  phone: z.string().max(30).optional(),
  creditLimitCentavos: centavos.nullable(),
  active: z.boolean(),
})
const utangPayment = z.object({
  paymentId: id,
  customerId: id,
  amountCentavos: amount,
  via: z.enum(['cash', 'gcash', 'maya']),
  reference: z.string().max(60).optional(),
})

const feesChanged = z.object({
  wallet: z.enum(['gcash', 'maya']),
  rows: z
    .array(z.object({ upToCentavos: amount, feeCentavos: centavos }))
    .min(1)
    .max(40)
    .refine((rows) => rows.every((r, i) => i === 0 || r.upToCentavos > rows[i - 1].upToCentavos)),
})
const loadSettings = z.object({ discountPercent: z.number().min(0).max(100) })

export const payloadSchemas: Record<StoreEventType, z.ZodTypeAny> = {
  'product.saved': productSaved,
  'stock.received': stockReceived,
  'stock.adjusted': stockAdjusted,
  'stock.counted': stockCounted,
  'sale.created': saleCreated,
  'sale.voided': saleVoided,
  'settings.changed': settingsChanged,
  'money.counted': moneyCounted,
  'cash.withdrawn': cashWithdrawn,
  'cash.entry': cashEntry,
  'load.sale': loadSale,
  'load.topup': loadTopup,
  'customer.saved': customerSaved,
  'utang.payment': utangPayment,
  'fees.changed': feesChanged,
  'load.settings': loadSettings,
}

export type ProductSavedPayload = z.infer<typeof productSaved>
export type SaleCreatedPayload = z.infer<typeof saleCreated>
export type CashEntryPayload = z.infer<typeof cashEntry>
export type LoadSalePayload = z.infer<typeof loadSale>
export type LoadTopupPayload = z.infer<typeof loadTopup>
export type CashWithdrawnPayload = z.infer<typeof cashWithdrawn>
export type SalePayment = z.infer<typeof payment>

/** Throws a ZodError when the payload does not match its event type. */
export function parsePayload(type: StoreEventType, payload: unknown): unknown {
  return payloadSchemas[type].parse(payload)
}
