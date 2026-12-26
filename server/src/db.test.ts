import { createTestDb } from '../test/pgliteDb'
import type { Db } from './db'

let db: Db
let close: () => Promise<void>
let reset: () => Promise<void>

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(() => reset())

const addUser = (username: string, password = 'secret-pass', role = 'owner') =>
  db.query(
    `insert into users (username, display_name, password_hash, role)
     values ($1::text, $1::text, crypt($2, gen_salt('bf', 10)), $3) returning id`,
    [username, password, role],
  )

describe('accounts schema', () => {
  it('has the three account tables', async () => {
    const rows = await db.query(
      `select table_name from information_schema.tables
       where table_schema = 'public' order by table_name`,
    )
    const names = rows.map((r) => r.table_name)
    expect(names).toEqual(expect.arrayContaining(['users', 'devices', 'sessions']))
  })

  it('hashes and checks passwords with crypt', async () => {
    await addUser('maria', 'right-pass')
    const check = (password: string) =>
      db.query(
        `select (password_hash = crypt($2, password_hash)) as ok from users where username = $1`,
        ['maria', password],
      )
    expect((await check('right-pass'))[0].ok).toBe(true)
    expect((await check('wrong-pass'))[0].ok).toBe(false)
  })

  it('treats usernames as case-insensitive and unique', async () => {
    await addUser('Maria')
    await expect(addUser('maria')).rejects.toThrow()
    const rows = await db.query(`select username from users where username = $1`, ['MARIA'])
    expect(rows).toHaveLength(1)
  })

  it('refuses a role other than owner or cashier', async () => {
    await expect(addUser('boss', 'secret-pass', 'admin')).rejects.toThrow()
  })
})

describe('Db.batch', () => {
  it('runs every statement and returns each one’s rows', async () => {
    const results = await db.batch([
      {
        text: `insert into devices (id, name) values ($1, $2) returning id`,
        params: ['d1', 'iPhone'],
      },
      { text: `select count(*)::int as n from devices` },
    ])
    expect(results[0][0].id).toBe('d1')
    expect(results[1][0].n).toBe(1)
  })

  it('is all or nothing', async () => {
    await expect(
      db.batch([
        { text: `insert into devices (id, name) values ('d1', 'iPhone')` },
        { text: `insert into devices (id, name) values ('d1', 'duplicate')` },
      ]),
    ).rejects.toThrow()
    const rows = await db.query(`select count(*)::int as n from devices`)
    expect(rows[0].n).toBe(0)
  })
})
