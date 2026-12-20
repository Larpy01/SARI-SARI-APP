import { receiptNumber } from './receipt'

it('builds DEVICECODE-yyyymmdd-0001 style numbers', () => {
  expect(receiptNumber('TAB1', '2026-12-20', 7)).toBe('TAB1-20261220-0007')
})
