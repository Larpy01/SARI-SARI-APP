import type { ProductSavedPayload } from '../domain/events'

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
