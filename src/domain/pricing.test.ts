import { changesPrices } from './pricing'

const a = { id: 'a', label: 'Piece', pieces: 1, priceCentavos: 100 }
const b = { id: 'b', label: 'Pack', pieces: 6, priceCentavos: 500 }
const base = { costCentavos: 50, sellOptions: [a, b] }

describe('changesPrices', () => {
  it('is false when no money changes', () => {
    expect(changesPrices(base, base)).toBe(false)
    expect(changesPrices(base, { ...base, sellOptions: [b, { ...a, label: 'x' }] })).toBe(false)
  })
  it('is true for a changed cost, price or set of options', () => {
    expect(changesPrices(base, { ...base, costCentavos: 60 })).toBe(true)
    expect(changesPrices(base, { ...base, sellOptions: [a] })).toBe(true)
    expect(changesPrices(base, { ...base, sellOptions: [a, b, { ...a, id: 'c' }] })).toBe(true)
    expect(changesPrices(base, { ...base, sellOptions: [{ ...a, priceCentavos: 1 }, b] })).toBe(
      true,
    )
  })
})
