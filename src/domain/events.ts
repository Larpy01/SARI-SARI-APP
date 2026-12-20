import { z } from 'zod'

export type StoreEventType =
  | 'product.saved'
  | 'stock.received'
  | 'stock.adjusted'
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
  syncState: 'pending' | 'confirmed'
  serverSeq?: number
}

const centavos = z.number().int().min(0)
const count = z.number().int().min(1)

const sellOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  pieces: count,
  priceCentavos: centavos,
})

const saleLineSchema = z.object({
  productId: z.string().min(1),
  optionId: z.string().min(1),
  name: z.string().min(1),
  label: z.string().min(1),
  pieces: count,
  qty: count,
  unitPriceCentavos: centavos,
})

export type SellOption = z.infer<typeof sellOptionSchema>
export type SaleLine = z.infer<typeof saleLineSchema>

const productSaved = z.object({
  productId: z.string().min(1),
  name: z.string().trim().min(1),
  brand: z.string().optional(),
  category: z.string().optional(),
  barcodes: z.array(z.string()),
  sellOptions: z.array(sellOptionSchema).min(1),
  costCentavos: centavos.nullable(),
  reorderLevel: z.number().int().min(0),
  ageRestricted: z.boolean(),
  active: z.boolean(),
  photoId: z.string().nullable(),
})

const stockReceived = z.object({ productId: z.string().min(1), pieces: count })

const stockAdjusted = z.object({
  productId: z.string().min(1),
  deltaPieces: z
    .number()
    .int()
    .refine((n) => n !== 0, 'deltaPieces must not be 0'),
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
    saleId: z.string().min(1),
    receiptNo: z.string().min(1),
    lines: z.array(saleLineSchema).min(1),
    totalCentavos: centavos,
    payment,
  })
  .refine(
    (s) => s.totalCentavos === s.lines.reduce((sum, l) => sum + l.qty * l.unitPriceCentavos, 0),
    'total must equal the sum of the lines',
  )

const saleVoided = z.object({ saleId: z.string().min(1), reason: z.string().trim().min(1) })

const settingsChanged = z.object({ key: z.literal('allowSellAtZero'), value: z.boolean() })

export const payloadSchemas: Record<StoreEventType, z.ZodTypeAny> = {
  'product.saved': productSaved,
  'stock.received': stockReceived,
  'stock.adjusted': stockAdjusted,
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
