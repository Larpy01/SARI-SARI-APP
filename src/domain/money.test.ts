import { formatPeso, pesosToCentavos } from './money'

describe('pesosToCentavos', () => {
  it('parses whole and decimal pesos exactly', () => {
    expect(pesosToCentavos('12.50')).toBe(1250)
    expect(pesosToCentavos('12.5')).toBe(1250)
    expect(pesosToCentavos('75')).toBe(7500)
  })
  it('accepts the ways people really type a price', () => {
    expect(pesosToCentavos('₱75')).toBe(7500)
    expect(pesosToCentavos(' 75 ')).toBe(7500)
    expect(pesosToCentavos('1,250.50')).toBe(125050)
    expect(pesosToCentavos('12,000')).toBe(1200000)
    expect(pesosToCentavos('.5')).toBe(50)
    expect(pesosToCentavos('75.')).toBe(7500)
    expect(pesosToCentavos('0')).toBe(0)
  })
  it('rejects bad input', () => {
    expect(pesosToCentavos('1.2.3')).toBeNull()
    expect(pesosToCentavos('1,25')).toBeNull()
    expect(pesosToCentavos('.')).toBeNull()
    expect(pesosToCentavos('₱')).toBeNull()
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
