import type { SellOption } from './events'

export interface PriceFields {
  costCentavos: number | null
  sellOptions: SellOption[]
}

/** True when a save would change what the product costs or sells for. */
export function changesPrices(existing: PriceFields, next: PriceFields): boolean {
  if (existing.costCentavos !== next.costCentavos) return true
  if (existing.sellOptions.length !== next.sellOptions.length) return true
  return next.sellOptions.some((o) => {
    const before = existing.sellOptions.find((b) => b.id === o.id)
    // Pieces are part of the price: ₱12 for 1 piece is not ₱12 for 12.
    return !before || before.priceCentavos !== o.priceCentavos || before.pieces !== o.pieces
  })
}
