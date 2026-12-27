import type { SaleRow } from '../db/schema'
import { addDays, percentChange, runningByHour, summarize } from './summary'

const sale = (over: Partial<SaleRow>): SaleRow => ({
  id: 's1',
  receiptNo: 'A-1',
  lines: [
    {
      productId: 'p1',
      optionId: 'o1',
      name: 'Coke',
      label: 'Piece',
      pieces: 1,
      qty: 2,
      unitPriceCentavos: 2000,
    },
  ],
  totalCentavos: 4000,
  payment: { method: 'cash' },
  recordedAt: '2026-12-27T02:00:00.000Z',
  businessDay: '2026-12-27',
  userId: 'u1',
  voidedAt: null,
  voidReason: null,
  ...over,
})

describe('summarize', () => {
  it('counts sales in the range and leaves voided ones out of the totals', () => {
    const result = summarize(
      [
        sale({}),
        sale({ id: 's2', voidedAt: '2026-12-27T03:00:00.000Z' }),
        sale({ id: 's3', businessDay: '2026-12-01' }),
      ],
      [],
      '2026-12-26',
      '2026-12-27',
    )
    expect(result.totalCentavos).toBe(4000)
    expect(result.count).toBe(1)
    expect(result.pieces).toBe(2)
    expect(result.voided).toHaveLength(1)
    expect(result.byDay.map((d) => d.totalCentavos)).toEqual([0, 4000])
    expect(result.byPayment.cash).toBe(4000)
    expect(result.linesWithoutCost).toBe(1)
  })

  it('moves dates across a month and year end', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })
})

describe('comparisons', () => {
  it('gives the percent change, and nothing when there is no earlier figure', () => {
    expect(percentChange(150, 100)).toBe(50)
    expect(percentChange(50, 100)).toBe(-50)
    expect(percentChange(100, 0)).toBeNull()
  })

  it('adds up sales hour by hour', () => {
    const hours = [
      { key: '08', totalCentavos: 100, count: 1 },
      { key: '10', totalCentavos: 50, count: 1 },
    ]
    expect(runningByHour(hours, 8, 11)).toEqual([100, 100, 150, 150])
  })
})
