import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, NetworkError } from '../api/client'
import { ensureDevice } from '../db/eventStore'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { cashierSession, makeFakeApi, ownerSession } from '../test/fakeApi'
import { useSession } from './context'
import { SessionProvider } from './SessionProvider'
import { loadSession, saveSession } from './store'

let db: StoreDb

beforeEach(() => {
  db = openStoreDb('test-' + newId())
})

afterEach(() => db.close())

function Probe() {
  const s = useSession()
  return (
    <div>
      <span data-testid="status">{s.status}</span>
      {s.status === 'signedIn' && (
        <>
          <span data-testid="role">{s.user.role}</span>
          <span data-testid="rejected">{String(s.rejected)}</span>
          <button onClick={() => void s.signOut()}>out</button>
        </>
      )}
      {s.status === 'signedOut' && (
        <>
          <span data-testid="offline">{String(s.offline)}</span>
          <span data-testid="setup">{String(s.needsSetup)}</span>
          <button onClick={s.retry}>retry</button>
          <button onClick={() => void s.signIn('maria', 'pw').catch(() => {})}>signin</button>
        </>
      )}
    </div>
  )
}

const renderProvider = (api = makeFakeApi(), onTokenChange = vi.fn()) =>
  render(
    <SessionProvider db={db} api={api} onTokenChange={onTokenChange}>
      <Probe />
    </SessionProvider>,
  )

describe('a stored sign-in', () => {
  it('opens the app with no network at all (review focus 6)', async () => {
    await saveSession(db, ownerSession)
    const onTokenChange = vi.fn()
    renderProvider(makeFakeApi(), onTokenChange) // every api call fails as offline
    expect(await screen.findByText('signedIn')).toBeInTheDocument()
    expect(screen.getByTestId('role')).toHaveTextContent('owner')
    expect(screen.getByTestId('rejected')).toHaveTextContent('false')
    expect(onTokenChange).toHaveBeenCalledWith('owner-token')
  })

  it('refreshes the role from the server when online', async () => {
    await saveSession(db, ownerSession)
    renderProvider(makeFakeApi({ me: async () => cashierSession.user }))
    await screen.findByText('signedIn')
    expect(await screen.findByText('cashier')).toBeInTheDocument()
    expect((await loadSession(db))?.user.role).toBe('cashier')
  })

  it('keeps the user signed in, and flags it, when the server says 401 (review focus 6)', async () => {
    await saveSession(db, ownerSession)
    renderProvider(
      makeFakeApi({
        me: async () => {
          throw new ApiError(401, 'unauthorized', 'Please sign in again')
        },
      }),
    )
    expect(await screen.findByText('true')).toBeInTheDocument()
    expect(screen.getByTestId('status')).toHaveTextContent('signedIn')
    expect(await loadSession(db)).not.toBeNull()
  })
})

describe('no stored sign-in', () => {
  it('reports offline, and Try again asks the server once more', async () => {
    const status = vi
      .fn()
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValueOnce({ needsSetup: false })
    const user = userEvent.setup()
    renderProvider(makeFakeApi({ status }))
    expect(await screen.findByTestId('offline')).toHaveTextContent('true')
    await user.click(screen.getByRole('button', { name: 'retry' }))
    expect(
      await screen.findByText('false', { selector: '[data-testid=offline]' }),
    ).toBeInTheDocument()
    expect(status).toHaveBeenCalledTimes(2)
  })

  it('knows when the store still needs its first owner', async () => {
    renderProvider(makeFakeApi({ status: async () => ({ needsSetup: true }) }))
    expect(await screen.findByTestId('setup')).toHaveTextContent('true')
  })

  it('signs in with this device’s id, stores the session and gives the token out', async () => {
    const login = vi.fn(async () => ownerSession)
    const onTokenChange = vi.fn()
    const user = userEvent.setup()
    renderProvider(
      makeFakeApi({ status: async () => ({ needsSetup: false }), login }),
      onTokenChange,
    )
    await user.click(await screen.findByRole('button', { name: 'signin' }))
    expect(await screen.findByText('signedIn')).toBeInTheDocument()
    const { deviceId } = await ensureDevice(db)
    expect(login).toHaveBeenCalledWith({
      username: 'maria',
      password: 'pw',
      deviceId,
      deviceName: 'Browser',
    })
    expect(await loadSession(db)).toEqual(ownerSession)
    expect(onTokenChange).toHaveBeenCalledWith('owner-token')
  })

  it('stays signed out when the sign-in fails', async () => {
    const login = async () => {
      throw new ApiError(401, 'invalid_credentials', 'Wrong username or password')
    }
    const user = userEvent.setup()
    renderProvider(makeFakeApi({ status: async () => ({ needsSetup: false }), login }))
    await user.click(await screen.findByRole('button', { name: 'signin' }))
    expect(screen.getByTestId('status')).toHaveTextContent('signedOut')
    expect(await loadSession(db)).toBeNull()
  })
})

describe('signing out', () => {
  it('clears only the sign-in, even if the server cannot be reached', async () => {
    await db.products.put({
      productId: 'p1',
      name: 'Coke',
      barcodes: [],
      sellOptions: [{ id: 'o', label: 'Piece', pieces: 1, priceCentavos: 100 }],
      costCentavos: null,
      reorderLevel: 0,
      ageRestricted: false,
      active: true,
      photoId: null,
      updatedAt: 'x',
    })
    await saveSession(db, ownerSession)
    const onTokenChange = vi.fn()
    const user = userEvent.setup()
    renderProvider(makeFakeApi({ status: async () => ({ needsSetup: false }) }), onTokenChange)
    await user.click(await screen.findByRole('button', { name: 'out' })) // logout() fails as offline
    expect(await screen.findByText('signedOut')).toBeInTheDocument()
    expect(await loadSession(db)).toBeNull()
    expect(await db.products.count()).toBe(1)
    expect(onTokenChange).toHaveBeenLastCalledWith(null)
  })
})
