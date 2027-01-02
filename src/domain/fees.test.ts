import { DEFAULT_FEES, feeFor, loadCost } from './fees'

it.each([
  [1, 1_000],
  [50_000, 1_000],
  [50_001, 2_000],
  [1_000_000, 20_000],
  [1_000_001, null],
])('fee for %i centavos', (amount, fee) => expect(feeFor(DEFAULT_FEES, amount)).toBe(fee))

it('takes the discount off the face amount', () => {
  expect(loadCost(10_000, 0)).toBe(10_000)
  expect(loadCost(10_000, 5)).toBe(9_500)
  expect(loadCost(999, 2.5)).toBe(974)
})
