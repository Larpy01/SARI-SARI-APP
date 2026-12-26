import { neon } from '@neondatabase/serverless'
import type { Db, Row } from './db'

/**
 * The production database: Neon over HTTP, which suits a Worker (no long-lived connection).
 * `sql.query()` only builds a query; it runs when awaited or when passed to `sql.transaction()`.
 */
export function neonDb(connectionString: string, factory: typeof neon = neon): Db {
  const sql = factory(connectionString)
  return {
    query: async (text, params = []) => (await sql.query(text, params)) as Row[],
    batch: async (statements) =>
      (await sql.transaction(statements.map((s) => sql.query(s.text, s.params ?? [])))) as Row[][],
  }
}
