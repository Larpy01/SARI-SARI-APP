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

describe('sync tables', () => {
  const insert = async (id: string, device = 'd1') => {
    const [user] = await db.query(`select id from users limit 1`)
    const rows = await db.query(
      `insert into events (id, device_id, user_id, device_seq, type, payload, occurred_at)
       values ($1, $2, $3, 1, 'settings.changed', '{"key":"k","value":true}', now()) returning seq`,
      [id, device, user.id],
    )
    return Number(rows[0].seq)
  }
  beforeEach(async () => {
    await addUser('maria')
    await db.query(`insert into devices (id, name) values ('d1', 'iPhone')`)
  })

  it('has the events and photos tables', async () => {
    const rows = await db.query(
      `select table_name from information_schema.tables where table_schema = 'public'`,
    )
    expect(rows.map((r) => r.table_name)).toEqual(expect.arrayContaining(['events', 'photos']))
  })

  it('refuses to update or delete an event', async () => {
    await insert('e1')
    await expect(db.query(`update events set type = 'x'`)).rejects.toThrow(
      'events cannot be changed or deleted',
    )
    await expect(db.query(`delete from events`)).rejects.toThrow(
      'events cannot be changed or deleted',
    )
  })

  it('numbers events in order, once per id, from a known device', async () => {
    expect(await insert('e1')).toBeLessThan(await insert('e2'))
    await expect(insert('e1')).rejects.toThrow()
    await expect(insert('e3', 'nope')).rejects.toThrow()
  })

  it('empties events on reset and keeps photo ids unique', async () => {
    await insert('e1')
    const photo = () =>
      db.query(
        `insert into photos (id, uploaded_by, bytes, data)
         select 'p1', id, 1, decode('AA==', 'base64') from users limit 1`,
      )
    await photo()
    await expect(photo()).rejects.toThrow()
    await reset()
    expect((await db.query(`select count(*)::int as n from events`))[0].n).toBe(0)
  })
})
