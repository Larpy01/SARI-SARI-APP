import { checkPassword, isStrongPassword } from './passwordRules'

const failed = (password: string, username?: string) =>
  checkPassword(password, username)
    .filter((r) => !r.ok)
    .map((r) => r.id)

it('names each rule that is not met yet', () => {
  expect(failed('')).toEqual(['length', 'upper', 'number', 'symbol', 'uncommon'])
  expect(failed('abcdefgh')).toEqual(['upper', 'number', 'symbol'])
  expect(failed('Mangga-2026')).toEqual([])
  expect(isStrongPassword('Mangga-2026')).toBe(true)
})
it('does not count a space as a symbol, and counts Ñ as a capital', () => {
  expect(failed('Mangga 2026')).toEqual(['symbol'])
  expect(failed('Ñiño-2026')).toEqual([])
})
it.each(['Password1!', 'Sarisari123!', 'Kasari@2026'])('refuses the guessable %s', (p) => {
  expect(failed(p)).toEqual(['uncommon'])
})
it('refuses the username', () => {
  expect(failed('Maria.Santos1', 'maria.santos1')).toEqual(['uncommon'])
})
