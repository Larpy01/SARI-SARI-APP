export interface FeeRow {
  upToCentavos: number
  feeCentavos: number
}

/** ₱10 for each ₱500 or part of it, up to ₱10,000. */
export const DEFAULT_FEES: FeeRow[] = Array.from({ length: 20 }, (_, i) => ({
  upToCentavos: (i + 1) * 50_000,
  feeCentavos: (i + 1) * 1_000,
}))

/** The chart's fee, or null when the amount is above it and the fee has to be typed. */
export function feeFor(rows: FeeRow[], amountCentavos: number): number | null {
  return rows.find((row) => amountCentavos <= row.upToCentavos)?.feeCentavos ?? null
}

/** What a load sale costs the store: the face amount less the discount it buys load at. */
export function loadCost(faceCentavos: number, discountPercent: number): number {
  return Math.round((faceCentavos * (100 - discountPercent)) / 100)
}
