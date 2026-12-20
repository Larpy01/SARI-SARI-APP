import type { ProductSavedPayload, SaleCreatedPayload } from '../domain/events'

/** A valid product.saved payload. Override any field. */
export function productPayload(overrides: Partial<ProductSavedPayload> = {}): ProductSavedPayload {
  return {
    productId: 'p1',
    name: 'Coke 1.5L',
    barcodes: [],
    sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 7500 }],
    costCentavos: 6000,
    reorderLevel: 0,
    ageRestricted: false,
    active: true,
    photoId: null,
    ...overrides,
  }
}

interface SaleOverrides {
  saleId?: string
  receiptNo?: string
  productId?: string
  optionId?: string
  qty?: number
  pieces?: number
  unitPriceCentavos?: number
}

/** A valid sale.created payload with one line. Override any field. */
export function salePayload(o: SaleOverrides = {}): SaleCreatedPayload {
  const qty = o.qty ?? 1
  const unitPriceCentavos = o.unitPriceCentavos ?? 7500
  const total = qty * unitPriceCentavos
  return {
    saleId: o.saleId ?? 's1',
    receiptNo: o.receiptNo ?? 'TEST-20261220-0001',
    lines: [
      {
        productId: o.productId ?? 'p1',
        optionId: o.optionId ?? 'o1',
        name: 'Coke 1.5L',
        label: 'Bottle',
        pieces: o.pieces ?? 1,
        qty,
        unitPriceCentavos,
      },
    ],
    totalCentavos: total,
    payment: { method: 'cash', tenderedCentavos: total },
  }
}
