import { createTestDb } from '../test/pgliteDb'
import type { Db } from './db'
import { getPhoto, putPhoto } from './photos'

let db: Db
let close: () => Promise<void>
let reset: () => Promise<void>
let userId: string

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(async () => {
  await reset()
  const [row] = await db.query(
    `insert into users (username, display_name, password_hash, role)
     values ('maria', 'Maria', 'x', 'owner') returning id`,
  )
  userId = String(row.id)
})

const base64 = (bytes: number) => Buffer.alloc(bytes, 7).toString('base64')

describe('photos', () => {
  it('returns what was stored, with its size', async () => {
    await putPhoto(db, userId, 'a-1', base64(500))
    expect(await getPhoto(db, 'a-1')).toEqual({ data: base64(500), bytes: 500 })
  })

  it('keeps the first photo of an id', async () => {
    await putPhoto(db, userId, 'a', base64(3))
    await putPhoto(db, userId, 'a', base64(9))
    expect((await getPhoto(db, 'a'))?.bytes).toBe(3)
  })

  it('refuses bad data and bad ids', async () => {
    for (const [id, data] of [
      ['a', 'not base64!!'],
      ['a', 'abc'],
      ['a', ''],
      ['a/b', base64(3)],
      ['x'.repeat(65), base64(3)],
    ])
      await expect(putPhoto(db, userId, id, data)).rejects.toMatchObject({ status: 400 })
  })

  it('refuses a photo over 300,000 bytes', async () => {
    await expect(putPhoto(db, userId, 'big', base64(300_001))).rejects.toMatchObject({
      status: 413,
      code: 'too_large',
    })
    expect(await getPhoto(db, 'big')).toBeNull()
    await putPhoto(db, userId, 'ok', base64(300_000))
    expect((await getPhoto(db, 'ok'))?.bytes).toBe(300_000)
  })
})
