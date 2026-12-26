import { PGlite } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Db, Row } from '../src/db'

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '../migrations')

/** Wraps an in-process Postgres (PGlite) in the same interface the server uses with Neon. */
export function pgliteAsDb(pg: PGlite): Db {
  return {
    query: async (text, params = []) => (await pg.query(text, params)).rows as Row[],
    batch: async (statements) =>
      pg.transaction(async (tx) => {
        const results: Row[][] = []
        for (const s of statements)
          results.push((await tx.query(s.text, s.params ?? [])).rows as Row[])
        return results
      }),
  }
}

/** An in-process Postgres with the real migrations applied. Used only by tests. */
export async function createTestDb(): Promise<{
  db: Db
  /** Empties every table so the next test starts clean (much faster than a new database). */
  reset(): Promise<void>
  close(): Promise<void>
}> {
  const pg = new PGlite({ extensions: { pgcrypto, citext } })
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  for (const file of files) await pg.exec(readFileSync(join(migrationsDir, file), 'utf8'))

  const db: Db = {
    query: async (text, params = []) => (await pg.query(text, params)).rows as Row[],
    batch: async (statements) =>
      pg.transaction(async (tx) => {
        const results: Row[][] = []
        for (const s of statements)
          results.push((await tx.query(s.text, s.params ?? [])).rows as Row[])
        return results
      }),
  }

  const reset = async () => {
    const tables = await pg.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public'`,
    )
    if (tables.rows.length > 0) {
      await pg.exec(
        `truncate ${tables.rows.map((t) => t.tablename).join(', ')} restart identity cascade`,
      )
    }
  }

  return { db, reset, close: () => pg.close() }
}
