import type { ProductRow, SaleRow } from '../db/schema'

export interface Bucket {
  key: string
  totalCentavos: number
  count: number
}

export interface ProductTotal {
  productId: string
  name: string
  pieces: number
  totalCentavos: number
}

export type PaymentKey = 'cash' | 'gcash' | 'maya' | 'other' | 'utang'

export interface Summary {
  totalCentavos: number
  count: number
  averageCentavos: number
  pieces: number
  profitCentavos: number
  linesWithoutCost: number
  byDay: Bucket[]
  byHour: Bucket[]
  byProduct: ProductTotal[]
  byPayment: Record<PaymentKey, number>
  voided: SaleRow[]
}

/** YYYY-MM-DD moved by a number of days. */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): string[] {
  const days: string[] = []
  // The limit stops a mistyped year from building millions of days.
  for (let day = from; day <= to && days.length < 3660; day = addDays(day, 1)) days.push(day)
  return days
}

const manilaHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila',
  hour: '2-digit',
  hourCycle: 'h23',
})

/** Totals for the given sales. Voided sales are listed separately and never counted. */
export function summarize(
  sales: SaleRow[],
  products: ProductRow[],
  from: string,
  to: string,
): Summary {
  const inRange = sales.filter((s) => s.businessDay >= from && s.businessDay <= to)
  const kept = inRange.filter((s) => !s.voidedAt)
  const costs = new Map(products.map((p) => [p.productId, p.costCentavos]))
  const days = new Map(
    daysBetween(from, to).map((key) => [key, { key, totalCentavos: 0, count: 0 }]),
  )
  const hours = new Map<string, Bucket>()
  const byProduct = new Map<string, ProductTotal>()
  const byPayment: Record<PaymentKey, number> = { cash: 0, gcash: 0, maya: 0, other: 0, utang: 0 }
  let totalCentavos = 0
  let pieces = 0
  let profitCentavos = 0
  let linesWithoutCost = 0

  for (const sale of kept) {
    totalCentavos += sale.totalCentavos
    const p = sale.payment
    byPayment[p.method === 'online' ? p.wallet : p.method] += sale.totalCentavos

    const hourKey = manilaHour.format(new Date(sale.recordedAt))
    const hour = hours.get(hourKey) ?? { key: hourKey, totalCentavos: 0, count: 0 }
    for (const bucket of [days.get(sale.businessDay), hour]) {
      if (!bucket) continue
      bucket.totalCentavos += sale.totalCentavos
      bucket.count += 1
    }
    hours.set(hourKey, hour)

    for (const line of sale.lines) {
      const linePieces = line.pieces * line.qty
      const amount = line.unitPriceCentavos * line.qty
      pieces += linePieces
      const total = byProduct.get(line.productId) ?? {
        productId: line.productId,
        name: line.name,
        pieces: 0,
        totalCentavos: 0,
      }
      total.pieces += linePieces
      total.totalCentavos += amount
      byProduct.set(line.productId, total)

      const cost = costs.get(line.productId)
      if (cost == null) linesWithoutCost += 1
      else profitCentavos += amount - cost * linePieces
    }
  }

  return {
    totalCentavos,
    count: kept.length,
    averageCentavos: kept.length ? Math.round(totalCentavos / kept.length) : 0,
    pieces,
    profitCentavos,
    linesWithoutCost,
    byDay: [...days.values()],
    byHour: [...hours.values()].sort((a, b) => a.key.localeCompare(b.key)),
    byProduct: [...byProduct.values()].sort((a, b) => b.totalCentavos - a.totalCentavos),
    byPayment,
    voided: inRange.filter((s) => s.voidedAt),
  }
}

const manilaTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Manila',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** The store clock time (HH:mm) of a UTC ISO time. */
export const storeTime = (iso: string): string => manilaTime.format(new Date(iso))

/** Whole percent change, or null when there is nothing earlier to compare with. */
export function percentChange(now: number, before: number): number | null {
  return before === 0 ? null : Math.round(((now - before) / before) * 100)
}

/** Running total of the day's sales at the end of each hour from `first` to `last`. */
export function runningByHour(byHour: Bucket[], first: number, last: number): number[] {
  let sum = 0
  const totals: number[] = []
  for (let hour = 0; hour <= last; hour++) {
    sum += byHour.find((b) => Number(b.key) === hour)?.totalCentavos ?? 0
    if (hour >= first) totals.push(sum)
  }
  return totals
}

/** The store clock time (HH:mm) right now. */
export const storeTimeNow = (): string => storeTime(new Date().toISOString())
