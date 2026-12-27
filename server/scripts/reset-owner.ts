// Forgot your password? This sets a new one straight in the database.
// Run it on your own computer:
//   npm run owner:reset          the real database (needs DATABASE_URL in the .env file)
//   npm run owner:reset:local    the throwaway test database in the .devdata folder
import { PGlite } from '@electric-sql/pglite'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import type { Db } from '../src/db'
import { ApiError } from '../src/errors'
import { neonDb } from '../src/neonDb'
import { listAccounts, recoverAccount } from '../src/recovery'
import { pgliteAsDb } from '../test/pgliteDb'

const args = process.argv.slice(2)
const local = args.includes('--local')
const userFlag = args.includes('--user') ? args[args.indexOf('--user') + 1] : undefined
// For automatic use only: NEW_PASSWORD=... together with --user skips every question.
const automatic = Boolean(userFlag && process.env.NEW_PASSWORD)

function fail(message: string): never {
  console.error(`\n${message}\n`)
  return process.exit(1) as never
}

async function ask(question: string, hidden = false): Promise<string> {
  let muted = false
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk)
      done()
    },
  })
  const rl = createInterface({ input: process.stdin, output, terminal: true })
  const pending = rl.question(question)
  muted = hidden // the question is already on screen; hide what is typed after it
  const answer = await pending
  rl.close()
  if (hidden) process.stdout.write('\n')
  return answer.trim()
}

function openDatabase(): { db: Db; label: string } {
  if (local) {
    if (!existsSync('./.devdata')) fail('No local test data found (there is no .devdata folder).')
    console.log(
      'Stop the local test server first (Ctrl+C in its terminal), or this can damage the test data.',
    )
    const pg = new PGlite('./.devdata', { extensions: { pgcrypto, citext } })
    return { db: pgliteAsDb(pg), label: 'the local test database (.devdata)' }
  }
  const url = process.env.DATABASE_URL
  if (!url) {
    fail(
      'DATABASE_URL is not set. Put your Neon connection string in the .env file (see README), or use npm run owner:reset:local for the test database.',
    )
  }
  return { db: neonDb(url), label: `the REAL database at ${new URL(url).host}` }
}

const { db, label } = openDatabase()
console.log(`\nWorking on ${label}\n`)

let accounts: Awaited<ReturnType<typeof listAccounts>>
try {
  accounts = await listAccounts(db)
} catch {
  fail(
    `Could not read the accounts from ${label}.\nCheck the internet connection, and that DATABASE_URL in the .env file is the right address.`,
  )
}
if (accounts.length === 0)
  fail('There are no accounts yet. Open the app and use the setup screen first.')

console.log('Accounts:')
for (const a of accounts) {
  const notes = [
    a.role === 'owner' ? 'Owner' : 'Cashier',
    a.active ? null : 'deactivated',
    a.locked ? 'locked' : null,
  ]
  console.log(`  ${a.username}  (${a.displayName}, ${notes.filter(Boolean).join(', ')})`)
}
console.log('')

const owners = accounts.filter((a) => a.role === 'owner')
let username = userFlag
if (!username) {
  const suggestion = owners.length === 1 ? owners[0].username : ''
  const typed = await ask(suggestion ? `Username [${suggestion}]: ` : 'Username: ')
  username = typed || suggestion
}
const target = accounts.find((a) => a.username.toLowerCase() === username!.toLowerCase())
if (!target) fail(`No account has the username "${username}".`)

let password = process.env.NEW_PASSWORD ?? ''
if (!automatic) {
  password = await ask('New password (8 or more characters): ', true)
  const again = await ask('Type it again: ', true)
  if (password !== again) fail('The two passwords are different. Nothing was changed.')
  const answer = await ask(
    `Change the password for ${target.displayName} (${target.username}) on ${label}? Type yes: `,
  )
  if (answer.toLowerCase() !== 'yes') fail('Cancelled. Nothing was changed.')
}

try {
  const done = await recoverAccount(db, target.username, password)
  console.log(
    `\nDone. ${done.displayName} (${done.username}) can now sign in with the new password.`,
  )
  console.log('Any device that was signed in as this account was signed out of the server.')
  console.log('It keeps its store data, and signs in again with the new password.\n')
} catch (error) {
  fail(error instanceof ApiError ? error.message : String(error))
}
process.exit(0)
