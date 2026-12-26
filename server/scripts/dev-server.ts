// A local stand-in for the real server, for trying the app on your own computer.
// It runs the real API code on a small database kept in the .devdata folder.
// Not part of the deployed app. Start it with: npm run dev:server
import { PGlite } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleRequest } from '../src/app'
import { pgliteAsDb } from '../test/pgliteDb'
import { planMigrations } from './migrations.mjs'

const PORT = 8787
const SETUP_CODE = 'dev-setup-code'
const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '../migrations')

const pg = new PGlite('./.devdata', { extensions: { pgcrypto, citext } })
await pg.exec(
  `create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`,
)
const applied = (await pg.query<{ name: string }>('select name from schema_migrations')).rows.map(
  (r) => r.name,
)
const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
for (const file of planMigrations(files, applied)) {
  await pg.exec(readFileSync(join(migrationsDir, file), 'utf8'))
  await pg.query('insert into schema_migrations (name) values ($1)', [file])
  console.log(`applied ${file}`)
}

const db = pgliteAsDb(pg)

createServer(async (req, res) => {
  try {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const body = Buffer.concat(chunks)
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && body.length > 0
    const request = new Request(`http://localhost:${PORT}${req.url}`, {
      method: req.method,
      headers: req.headers as Record<string, string>,
      body: hasBody ? body : undefined,
    })
    const response = await handleRequest(request, { db, setupCode: SETUP_CODE })
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  } catch (error) {
    console.error(error)
    res.writeHead(500, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { code: 'server_error', message: 'Something went wrong' } }))
  }
}).listen(PORT, () => {
  console.log(`Local test server ready on http://localhost:${PORT}`)
  console.log(`Setup code for the first owner: ${SETUP_CODE}`)
  console.log('Test data is kept in the .devdata folder. Delete that folder to start over.')
})
