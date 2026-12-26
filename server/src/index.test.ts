import type { Db } from './db'
import { createWorker, type Env } from './index'

const fakeDb = {} as Db
const env = (over: Partial<Env> = {}) =>
  ({ DATABASE_URL: 'postgres://example', SETUP_CODE: 'a-long-setup-code', ...over }) as Env
const get = (path: string) => new Request(`https://store.example${path}`)

describe('Worker entry', () => {
  it('answers 500 server_misconfigured, and never builds a database, when a secret is missing', async () => {
    const makeDb = vi.fn(() => fakeDb)
    const worker = createWorker(makeDb)
    for (const missing of [{ DATABASE_URL: '' }, { SETUP_CODE: '' }]) {
      const res = await worker.fetch(get('/api/health'), env(missing))
      expect(res.status).toBe(500)
      expect(await res.json()).toMatchObject({ error: { code: 'server_misconfigured' } })
    }
    expect(makeDb).not.toHaveBeenCalled()
  })

  it('serves the API when both secrets are set, building the database from the address', async () => {
    const makeDb = vi.fn(() => fakeDb)
    const worker = createWorker(makeDb)
    const res = await worker.fetch(get('/api/health'), env())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(makeDb).toHaveBeenCalledWith('postgres://example')
  })

  it('answers 404 for a path outside /api without needing any secret', async () => {
    const worker = createWorker(() => fakeDb)
    const res = await worker.fetch(get('/nothing-here'), env({ DATABASE_URL: '', SETUP_CODE: '' }))
    expect(res.status).toBe(404)
  })
})
