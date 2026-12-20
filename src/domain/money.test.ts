import { formatPeso, pesosToCentavos } from './money'

describe('pesosToCentavos', () => {
  it('parses whole and decimal pesos exactly', () => {
    expect(pesosToCentavos('12.50')).toBe(1250)
    expect(pesosToCentavos('12.5')).toBe(1250)
    expect(pesosToCentavos('75')).toBe(7500)
  })
  it('rejects bad input', () => {
    expect(pesosToCentavos('12.505')).toBeNull()
    expect(pesosToCentavos('-1')).toBeNull()
    expect(pesosToCentavos('abc')).toBeNull()
    expect(pesosToCentavos('')).toBeNull()
  })
})

describe('formatPeso', () => {
  it('formats centavos as pesos with grouping', () => {
    expect(formatPeso(123450)).toBe('₱1,234.50')
    expect(formatPeso(800)).toBe('₱8.00')
  })
})
