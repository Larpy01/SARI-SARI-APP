/** Whole centavos. Money is never stored as a decimal number of pesos. */
export type Centavos = number

/** Parses '12.5' or '75' into centavos. Returns null for anything that is not a plain amount with up to 2 decimals. */
export function pesosToCentavos(input: string): Centavos | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim())
  if (!match) return null
  const pesos = Number(match[1])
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
