import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { makeFakeApi, ownerSession } from '../test/fakeApi'
import { useSession } from './context'
import { SessionProvider } from './SessionProvider'
import { loadSession } from './store'

let db: StoreDb
beforeEach(() => {
  db = openStoreDb('test-' + newId())
  sessionStorage.clear()
})
afterEach(() => db.close())

function Probe({ remember }: { remember: boolean }) {
  const s = useSession()
  return (
    <>
      <p>status:{s.status}</p>
      {s.status === 'signedOut' && (
        <button onClick={() => void s.signIn('maria', 'x', remember)}>go</button>
      )}
    </>
  )
}
const logout = vi.fn(async () => {})
const api = makeFakeApi({
  status: async () => ({ needsSetup: false }),
  login: async () => ownerSession,
  logout,
})
const open = (remember: boolean) =>
  render(
    <SessionProvider db={db} api={api} onTokenChange={() => {}}>
      <Probe remember={remember} />
    </SessionProvider>,
  )

async function signInAndReopen(remember: boolean, closed: boolean) {
  const first = open(remember)
  await userEvent.click(await screen.findByRole('button', { name: 'go' }))
  await screen.findByText('status:signedIn')
  first.unmount()
  // Closing the app empties sessionStorage; a reload keeps it.
  if (closed) sessionStorage.clear()
  open(remember)
}

it('stays signed in after closing when remembered', async () => {
  await signInAndReopen(true, true)
  expect(await screen.findByText('status:signedIn')).toBeInTheDocument()
})

it('stays signed in through a reload when not remembered', async () => {
  await signInAndReopen(false, false)
  expect(await screen.findByText('status:signedIn')).toBeInTheDocument()
})

it('signs out after closing when not remembered', async () => {
  logout.mockClear()
  await signInAndReopen(false, true)
  expect(await screen.findByText('status:signedOut')).toBeInTheDocument()
  await waitFor(async () => expect(await loadSession(db)).toBeNull())
  expect(logout).toHaveBeenCalled()
})
