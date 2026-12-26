/** Whole centavos. Money is never stored as a decimal number of pesos. */
export type Centavos = number

/**
 * Parses what people type for a price: 75, 12.5, 1,250.50, ₱75, .5 or 75.
 * Returns null for anything that is not an amount with at most 2 decimals.
 */
export function pesosToCentavos(input: string): Centavos | null {
  const text = input.replace(/[\s₱]/g, '')
  if (!/\d/.test(text)) return null
  const match = /^(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{0,2}))?$/.exec(text)
  if (!match) return null
  const pesos = Number((match[1] || '0').replaceAll(',', ''))
  const cents = Number((match[2] ?? '').padEnd(2, '0'))
  return pesos * 100 + cents
}

/** 123450 -> '₱1,234.50' */
export function formatPeso(c: Centavos): string {
  const sign = c < 0 ? '-' : ''
  const abs = Math.abs(c)
  const pesos = Math.trunc(abs / 100).toLocaleString('en-US')
  const cents = String(abs % 100).padStart(2, '0')
  return `${sign}₱${pesos}.${cents}`
}
