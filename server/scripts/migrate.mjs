// Applies any new files from server/migrations to the database named in DATABASE_URL.
// Safe to run again: files that were applied are skipped. Run it with: npm run db:migrate
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { planMigrations } from './migrations.mjs'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is not set. Put it in a .env file (see .dev.vars.example).')
  process.exit(1)
}

const dir = join(dirname(fileURLToPath(import.meta.url)), '../migrations')
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()

const client = new pg.Client({ connectionString: url })
await client.connect()
try {
  await client.query(
    `create table if not exists schema_migrations (
       name text primary key,
       applied_at timestamptz not null default now()
     )`,
  )
  const applied = (await client.query('select name from schema_migrations order by name')).rows.map(
    (r) => r.name,
  )
  const pending = planMigrations(files, applied)
  for (const file of files) if (!pending.includes(file)) console.log(`skipped ${file}`)
  for (const file of pending) {
    await client.query('begin')
    try {
      await client.query(readFileSync(join(dir, file), 'utf8'))
      await client.query('insert into schema_migrations (name) values ($1)', [file])
      await client.query('commit')
      console.log(`applied ${file}`)
    } catch (error) {
      await client.query('rollback')
      throw error
    }
  }
} finally {
  await client.end()
}
