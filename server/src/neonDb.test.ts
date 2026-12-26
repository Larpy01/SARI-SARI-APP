import type { neon } from '@neondatabase/serverless'
import { neonDb } from './neonDb'

/** A stand-in for the Neon driver that records how it is called. */
function fakeNeon() {
  const calls = {
    connection: '',
    queries: [] as { text: string; params: unknown[] }[],
    transactions: [] as { text: string }[][],
  }
  const factory = ((connection: string) => {
    calls.connection = connection
    const sql = {
      // Like the real driver, `query` returns something that runs when awaited or handed to `transaction`.
      query: (text: string, params: unknown[] = []) => {
        const q = { text, params, then: (ok: (rows: unknown[]) => void) => ok([{ ran: text }]) }
        calls.queries.push({ text, params })
        return q
      },
      transaction: async (queries: { text: string }[]) => {
        calls.transactions.push(queries)
        return queries.map((q) => [{ ran: q.text }])
      },
    }
    return sql
  }) as unknown as typeof neon
  return { calls, factory }
}

describe('neonDb', () => {
  it('connects with the given address and runs one statement with its parameters', async () => {
    const { calls, factory } = fakeNeon()
    const db = neonDb('postgres://example', factory)
    const rows = await db.query('select $1', ['a'])
    expect(calls.connection).toBe('postgres://example')
    expect(calls.queries).toEqual([{ text: 'select $1', params: ['a'] }])
    expect(rows).toEqual([{ ran: 'select $1' }])
  })

  it('runs a batch as ONE transaction call and returns one row list per statement', async () => {
    const { calls, factory } = fakeNeon()
    const db = neonDb('postgres://example', factory)
    const results = await db.batch([{ text: 'insert 1', params: [1] }, { text: 'insert 2' }])
    expect(calls.transactions).toHaveLength(1)
    expect(calls.transactions[0].map((q) => q.text)).toEqual(['insert 1', 'insert 2'])
    expect(results).toEqual([[{ ran: 'insert 1' }], [{ ran: 'insert 2' }]])
  })
})
