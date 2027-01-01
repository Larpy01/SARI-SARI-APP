import { z } from 'zod'

export type StoreEventType =
  | 'product.saved'
  | 'stock.received'
  | 'stock.adjusted'
  | 'stock.counted'
  | 'sale.created'
  | 'sale.voided'
  | 'settings.changed'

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

export const payloadSchemas: Record<StoreEventType, z.ZodTypeAny> = {
  'product.saved': productSaved,
  'stock.received': stockReceived,
  'stock.adjusted': stockAdjusted,
  'stock.counted': stockCounted,
  'sale.created': saleCreated,
  'sale.voided': saleVoided,
  'settings.changed': settingsChanged,
}

export type ProductSavedPayload = z.infer<typeof productSaved>
export type SaleCreatedPayload = z.infer<typeof saleCreated>
export type SalePayment = z.infer<typeof payment>

/** Throws a ZodError when the payload does not match its event type. */
export function parsePayload(type: StoreEventType, payload: unknown): unknown {
  return payloadSchemas[type].parse(payload)
}
