import { createTestDb } from '../test/pgliteDb'
import { login, setupFirstOwner, type Session } from './auth'
import type { Db } from './db'
import { changeOwnPassword } from './users'
import { validatePassword } from './validation'

let db: Db
let close: () => Promise<void>
let reset: () => Promise<void>
let owner: Session
const phone = { id: 'd1', name: 'phone' }

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(async () => {
  await reset()
  owner = await setupFirstOwner(
    db,
    { username: 'maria', displayName: 'Maria', password: 'Right-pass-1' },
    phone,
  )
})

const code = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code: string }) => e.code,
  )
const guess = (password: string) => code(login(db, { username: 'maria', password }, phone))

it('allows only five guesses even when they arrive together', async () => {
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => guess(`wrong-${i}-pw`)))
  expect(results.filter((r) => r === 'invalid_credentials')).toHaveLength(5)
  expect(results.filter((r) => r === 'locked')).toHaveLength(15)
  expect(await guess('Right-pass-1')).toBe('locked')
})

it('starts counting again once a lock has ended', async () => {
  for (let i = 0; i < 5; i++) await guess('wrong-pass')
  await db.query(`update users set locked_until = now() - interval '1 minute'`)
  expect(await guess('wrong-pass')).toBe('invalid_credentials')
  expect(await guess('Right-pass-1')).toBe('ok')
})

it('limits guesses of the current password when changing it', async () => {
  const change = (current: string) =>
    code(changeOwnPassword(db, owner.user.id, current, 'Another-pass-9', 'x'))
  for (let i = 0; i < 5; i++) expect(await change('wrong-pass')).toBe('invalid_credentials')
  expect(await change('Right-pass-1')).toBe('locked')
})

it.each(['12345678', 'password', 'Password123', 'qwertyuiop', 'aaaaaaaa'])(
  'refuses the easy password %s',
  (password) => expect(() => validatePassword(password)).toThrow(/easy to guess/),
)
it('refuses the username as the password', () => {
  expect(() => validatePassword('MariaSantos', 'mariasantos')).toThrow(/easy to guess/)
})
it('counts the limit in bytes, because bcrypt cuts the rest off', () => {
  expect(() => validatePassword('ñ'.repeat(40))).toThrow(/too long/)
  expect(() => validatePassword('A long ordinary sentence, here 1')).not.toThrow()
})
