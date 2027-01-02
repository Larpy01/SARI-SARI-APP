import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import { ApiError, NetworkError, type ApiClient } from './api/client'
import { openStoreDb, type StoreDb } from './db/schema'
import { newId } from './domain/ids'
import { t } from './i18n/t'
import { loadSession, saveSession } from './session/store'
import { cashierSession, makeFakeApi, ownerSession } from './test/fakeApi'

let db: StoreDb

beforeEach(() => {
  db = openStoreDb('app-test-' + newId())
})

afterEach(() => db.close())

const open = () => db
const cannotOpen = () => {
  throw new Error('IndexedDB is blocked')
}

describe('opening the app', () => {
  it('shows the title and the main navigation when signed in', async () => {
    await saveSession(db, ownerSession)
    render(<App open={open} api={makeFakeApi()} />)
    expect(screen.getByRole('heading', { name: 'Kasari Store' })).toBeInTheDocument()
    expect(await screen.findByRole('navigation', { name: t('nav.label') })).toBeInTheDocument()
  })

  it('shows_error_when_db_cannot_open (review focus 4)', async () => {
    render(<App open={cannotOpen} api={makeFakeApi()} />)
    expect(await screen.findByText(t('storage.cannotOpen'))).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Kasari Store' })).toBeInTheDocument()
  })
})

describe('signing in', () => {
  const signInApi = (login: ApiClient['login']) =>
    makeFakeApi({ status: async () => ({ needsSetup: false }), login })

  async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText(t('signin.username')), 'maria')
    await user.type(screen.getByLabelText(t('signin.password')), 'Maria-pass-1')
    await user.click(screen.getByRole('button', { name: t('signin.button') }))
  }

  it('shows the app after a good sign-in and remembers it', async () => {
    const login = vi.fn(async () => ownerSession)
    const user = userEvent.setup()
    render(<App open={open} api={signInApi(login)} />)
    await fillAndSubmit(user)
    expect(await screen.findByRole('heading', { name: t('nav.overview') })).toBeInTheDocument()
    expect(await loadSession(db)).toEqual(ownerSession)
  })

  it('says so for a wrong password', async () => {
    const login = vi.fn(async () => {
      throw new ApiError(401, 'invalid_credentials', 'Wrong username or password')
    })
    const user = userEvent.setup()
    render(<App open={open} api={signInApi(login)} />)
    await fillAndSubmit(user)
    expect(await screen.findByText(t('signin.invalid'))).toBeInTheDocument()
    expect(screen.queryByLabelText(t('sell.search'))).not.toBeInTheDocument()
  })

  it('says so when the account is locked', async () => {
    const login = vi.fn(async () => {
      throw new ApiError(429, 'locked', 'Too many')
    })
    const user = userEvent.setup()
    render(<App open={open} api={signInApi(login)} />)
    await fillAndSubmit(user)
    expect(await screen.findByText(t('signin.locked'))).toBeInTheDocument()
  })

  it('says so when the device is blocked, and when there is no connection', async () => {
    const blocked = vi.fn(async () => {
      throw new ApiError(403, 'device_revoked', 'blocked')
    })
    const user = userEvent.setup()
    const first = render(<App open={open} api={signInApi(blocked)} />)
    await fillAndSubmit(user)
    expect(await screen.findByText(t('signin.deviceRevoked'))).toBeInTheDocument()
    first.unmount()
    const offline = vi.fn(async () => {
      throw new NetworkError()
    })
    render(<App open={open} api={signInApi(offline)} />)
    await fillAndSubmit(user)
    expect(await screen.findByText(t('signin.needsInternet'))).toBeInTheDocument()
  })

  it('does not sign in twice on a double click', async () => {
    let finish: (s: typeof ownerSession) => void = () => {}
    const login = vi.fn(() => new Promise<typeof ownerSession>((resolve) => (finish = resolve)))
    const user = userEvent.setup()
    render(<App open={open} api={signInApi(login)} />)
    await user.type(await screen.findByLabelText(t('signin.username')), 'maria')
    await user.type(screen.getByLabelText(t('signin.password')), 'Maria-pass-1')
    await user.dblClick(screen.getByRole('button', { name: t('signin.button') }))
    finish(ownerSession)
    await screen.findByRole('heading', { name: t('nav.overview') })
    expect(login).toHaveBeenCalledTimes(1)
  })

  it('on the first launch with no internet, says so and offers Try again (review focus 6)', async () => {
    const status = vi
      .fn()
      .mockRejectedValueOnce(new NetworkError())
      .mockResolvedValueOnce({ needsSetup: false })
    const user = userEvent.setup()
    render(<App open={open} api={makeFakeApi({ status })} />)
    expect(await screen.findByText(t('signin.needsInternet'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('signin.retry') }))
    expect(await screen.findByLabelText(t('signin.username'))).toBeInTheDocument()
  })
})

describe('first owner setup', () => {
  const setupApi = (setup: ApiClient['setup']) =>
    makeFakeApi({ status: async () => ({ needsSetup: true }), setup })

  async function fill(user: ReturnType<typeof userEvent.setup>, confirm = 'Maria-pass-1') {
    await user.type(await screen.findByLabelText(t('setup.code')), 'the-code')
    await user.type(screen.getByLabelText(t('setup.name')), 'Maria Santos')
    await user.type(screen.getByLabelText(t('setup.username')), 'maria')
    await user.type(screen.getByLabelText(t('setup.password')), 'Maria-pass-1')
    await user.type(screen.getByLabelText(t('setup.confirm')), confirm)
    await user.click(screen.getByRole('button', { name: t('setup.button') }))
  }

  it('creates the owner and shows the app', async () => {
    const setup = vi.fn(async () => ownerSession)
    const user = userEvent.setup()
    render(<App open={open} api={setupApi(setup)} />)
    await fill(user)
    expect(await screen.findByRole('heading', { name: t('nav.overview') })).toBeInTheDocument()
    expect(setup).toHaveBeenCalledWith(
      expect.objectContaining({
        setupCode: 'the-code',
        username: 'maria',
        displayName: 'Maria Santos',
      }),
    )
  })

  it('shows a message for a wrong setup code', async () => {
    const setup = vi.fn(async () => {
      throw new ApiError(403, 'invalid_setup_code', 'The setup code is wrong')
    })
    const user = userEvent.setup()
    render(<App open={open} api={setupApi(setup)} />)
    await fill(user)
    expect(await screen.findByText(t('setup.invalidCode'))).toBeInTheDocument()
  })

  it('checks the two passwords match before calling the server', async () => {
    const setup = vi.fn(async () => ownerSession)
    const user = userEvent.setup()
    render(<App open={open} api={setupApi(setup)} />)
    await fill(user, 'something-else')
    expect(await screen.findByText(t('setup.mismatch'))).toBeInTheDocument()
    expect(setup).not.toHaveBeenCalled()
  })
})

describe('a signed-in device', () => {
  it('shows a banner, and keeps working, when the server rejects the sign-in (review focus 6)', async () => {
    await saveSession(db, ownerSession)
    const me = async () => {
      throw new ApiError(401, 'unauthorized', 'Please sign in again')
    }
    const user = userEvent.setup()
    render(<App open={open} api={makeFakeApi({ me })} />)
    expect(await screen.findByText(t('session.rejected'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('nav.products') }))
    expect(await screen.findByRole('button', { name: t('product.add') })).toBeInTheDocument()
  })

  it('takes the owner-only switch away when the server says the role is now cashier', async () => {
    await saveSession(db, ownerSession)
    const user = userEvent.setup()
    render(<App open={open} api={makeFakeApi({ me: async () => cashierSession.user })} />)
    await screen.findByLabelText(t('sell.search'))
    await user.click(screen.getByRole('button', { name: t('nav.sales') }))
    await screen.findByText(t('sales.title'))
    await screen.findByText(t('sales.none'))
    // give the background role refresh time to land, then look again
    await vi.waitFor(() =>
      expect(screen.queryByLabelText(t('settings.allowZero'))).not.toBeInTheDocument(),
    )
  })

  it('records new events under the real user id', async () => {
    await saveSession(db, cashierSession)
    const user = userEvent.setup()
    render(<App open={open} api={makeFakeApi()} />)
    await user.click(await screen.findByRole('button', { name: t('nav.products') }))
    await user.click(await screen.findByRole('button', { name: t('product.add') }))
    await user.type(screen.getByLabelText(t('product.name')), 'Coke')
    await user.type(screen.getByLabelText(`${t('product.optionPrice')} 1`), '75')
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    await screen.findByText('₱75.00')
    const [event] = await db.events.toArray()
    expect(event.userId).toBe('u-ana')
  })
})
