import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { saveProduct, type Ctx } from '../commands'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t, useLanguage } from '../i18n/t'
import { SessionProvider } from '../session/SessionProvider'
import { saveSession } from '../session/store'
import { makeFakeApi, ownerSession } from '../test/fakeApi'
import Shell from './Shell'

let db: StoreDb
let ctx: Ctx

beforeEach(() => {
  db = openStoreDb('test-' + newId())
  ctx = { db, user: { id: 'owner1', role: 'owner' } }
})

afterEach(() => db.close())

describe('Shell', () => {
  it('shows the persistence banner when storage is not persistent', async () => {
    render(<Shell ctx={ctx} persist={async () => false} />)
    expect(await screen.findByText(t('storage.notPersistent'))).toBeInTheDocument()
  })

  it('hides the banner when storage is persistent', async () => {
    render(<Shell ctx={ctx} persist={async () => true} />)
    await screen.findByRole('navigation', { name: t('nav.label') })
    expect(screen.queryByText(t('storage.notPersistent'))).not.toBeInTheDocument()
  })

  it('switches between the four screens', async () => {
    const user = userEvent.setup()
    render(<Shell ctx={ctx} persist={async () => true} />)
    await user.click(screen.getByRole('button', { name: t('nav.sell') }))
    expect(await screen.findByLabelText(t('sell.search'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('nav.products') }))
    expect(await screen.findByRole('button', { name: t('product.add') })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('nav.stock') }))
    expect(await screen.findByText(t('stock.none'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('nav.sales') }))
    expect(await screen.findByText(t('sales.title'))).toBeInTheDocument()
  })

  it('keeps the cart after visiting another tab', async () => {
    await saveProduct(ctx, {
      productId: 'p1',
      name: 'Coke',
      barcodes: [],
      sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 2000 }],
      costCentavos: null,
      reorderLevel: 0,
      ageRestricted: false,
      active: true,
      photoId: null,
    })
    const user = userEvent.setup()
    render(<Shell ctx={ctx} persist={async () => true} />)
    await user.click(screen.getByRole('button', { name: t('nav.sell') }))
    await user.click(await screen.findByRole('button', { name: 'Coke' }))
    await user.click(screen.getByRole('button', { name: t('nav.products') }))
    await user.click(screen.getByRole('button', { name: t('nav.sell') }))
    expect(await screen.findByTestId('cart-total')).toHaveTextContent('₱20.00')
  })

  it('opens Settings from the account menu, and Escape closes the menu', async () => {
    await saveSession(db, ownerSession)
    const user = userEvent.setup()
    render(
      <SessionProvider db={db} api={makeFakeApi()} onTokenChange={() => {}}>
        <Shell ctx={ctx} persist={async () => true} />
      </SessionProvider>,
    )
    const account = await screen.findByRole('button', { name: /Maria Santos/ })
    await user.click(account)
    expect(screen.getByRole('button', { name: t('account.signOut') })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: t('account.signOut') })).not.toBeInTheDocument()
    await user.click(account)
    await user.click(screen.getByRole('button', { name: t('nav.settings') }))
    expect(await screen.findByText(t('account.passwordTitle'))).toBeInTheDocument()
  })

  it('switches language from the account menu', async () => {
    await saveSession(db, ownerSession)
    const user = userEvent.setup()
    function App() {
      useLanguage()
      return <Shell ctx={ctx} persist={async () => true} />
    }
    render(
      <SessionProvider db={db} api={makeFakeApi()} onTokenChange={() => {}}>
        <App />
      </SessionProvider>,
    )
    await user.click(await screen.findByRole('button', { name: /Maria Santos/ }))
    await user.click(screen.getByRole('button', { name: /^Language/ }))
    await user.click(screen.getByRole('button', { name: 'Bisaya' }))
    expect(screen.getByRole('button', { name: 'Baligya' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(screen.getByRole('button', { name: 'Sell' })).toBeInTheDocument()
  })

  it('switches dark mode on and off', async () => {
    const user = userEvent.setup()
    render(<Shell ctx={ctx} persist={async () => true} />)
    const toggle = screen.getByRole('switch', { name: t('theme.dark') })
    await user.click(toggle)
    expect(document.documentElement.dataset.theme).toBe('dark')
    await user.click(toggle)
    expect(document.documentElement.dataset.theme).toBe('light')
  })

  it('searches products from the sidebar', async () => {
    const user = userEvent.setup()
    render(<Shell ctx={ctx} persist={async () => true} />)
    await user.click(screen.getByRole('button', { name: t('nav.stock') }))
    await user.type(screen.getByRole('searchbox', { name: t('nav.search') }), 'coke{Enter}')
    expect(await screen.findByRole('searchbox', { name: t('sell.search') })).toHaveValue('coke')
  })

  it('collapses and expands the sidebar', async () => {
    const user = userEvent.setup()
    render(<Shell ctx={ctx} persist={async () => true} />)
    await user.click(screen.getByRole('button', { name: t('nav.collapse') }))
    await user.click(screen.getByRole('button', { name: t('nav.expand') }))
    expect(screen.getByRole('button', { name: t('nav.collapse') })).toBeInTheDocument()
  })

  it('shows the signed-in account under Settings', async () => {
    await saveSession(db, ownerSession)
    const user = userEvent.setup()
    render(
      <SessionProvider db={db} api={makeFakeApi()} onTokenChange={() => {}}>
        <Shell ctx={ctx} persist={async () => true} />
      </SessionProvider>,
    )
    await user.click(await screen.findByRole('button', { name: /Maria Santos/ }))
    await user.click(screen.getByRole('button', { name: t('nav.settings') }))
    expect(await screen.findByText(t('account.passwordTitle'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('account.signOut') })).toBeInTheDocument()
  })

  async function signedIn() {
    await saveSession(db, ownerSession)
    const user = userEvent.setup()
    render(
      <SessionProvider db={db} api={makeFakeApi()} onTokenChange={() => {}}>
        <Shell ctx={ctx} persist={async () => true} />
      </SessionProvider>,
    )
    await screen.findByRole('button', { name: /Maria Santos/ })
    return user
  }

  it('groups the pages under headings', async () => {
    await signedIn()
    const expected = [
      ['nav.groupOverview', ['nav.overview']],
      ['nav.groupSales', ['nav.sell', 'nav.sales']],
      ['nav.groupInventory', ['nav.products', 'nav.stock']],
      ['nav.groupReports', ['nav.reports']],
    ] as const
    for (const [heading, pages] of expected) {
      const group = screen.getByRole('group', { name: t(heading) })
      expect(
        within(group)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(pages.map((page) => t(page)))
    }
  })

  it('hides the owner groups from a cashier', async () => {
    ctx = { db, user: { id: 'cash1', role: 'cashier' } }
    render(<Shell ctx={ctx} persist={async () => true} />)
    await screen.findByRole('group', { name: t('nav.groupSales') })
    expect(screen.queryByRole('group', { name: t('nav.groupOverview') })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: t('nav.groupReports') })).not.toBeInTheDocument()
  })

  it('shows Dark mode only inside the account menu when signed in', async () => {
    const user = await signedIn()
    expect(screen.queryByRole('switch', { name: t('theme.dark') })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Maria Santos/ }))
    expect(screen.getAllByRole('switch', { name: t('theme.dark') })).toHaveLength(1)
  })

  const nav = () => screen.getByRole('navigation', { name: t('nav.label') })
  const tab = (key: Parameters<typeof t>[0]) => within(nav()).getByRole('button', { name: t(key) })
  const menu = () => within(document.getElementById('account-menu')!)

  it('opens on the Dashboard for the owner', async () => {
    await signedIn()
    expect(tab('nav.overview')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { level: 2, name: t('nav.overview') })).toBeInTheDocument()
  })

  it('opens on Sell for a cashier, who has no Dashboard', async () => {
    ctx = { db, user: { id: 'cash1', role: 'cashier' } }
    render(<Shell ctx={ctx} persist={async () => true} />)
    expect(await screen.findByLabelText(t('sell.search'))).toBeInTheDocument()
    expect(tab('nav.sell')).toHaveAttribute('aria-current', 'page')
  })

  it('keeps Dashboard, Sell, Sales history and Cash and load on the phone bar', async () => {
    await signedIn()
    for (const key of ['nav.overview', 'nav.sell', 'nav.sales', 'nav.cash'] as const)
      expect(tab(key)).not.toHaveClass('wide-tab')
    for (const key of ['nav.products', 'nav.stock', 'nav.reports'] as const)
      expect(tab(key)).toHaveClass('wide-tab')
  })

  it('lists the pages left off the phone bar in the account menu', async () => {
    const user = await signedIn()
    await user.click(screen.getByRole('button', { name: /Maria Santos/ }))
    await user.click(menu().getByRole('button', { name: t('nav.stock') }))
    expect(await screen.findByText(t('stock.none'))).toBeInTheDocument()
  })

  it('counts low stock on More, since Stocks is under it on a phone', async () => {
    await saveProduct(ctx, {
      productId: 'p1',
      name: 'Coke',
      barcodes: [],
      sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 2000 }],
      costCentavos: null,
      reorderLevel: 0,
      ageRestricted: false,
      active: true,
      photoId: null,
    })
    await signedIn()
    const more = screen.getByRole('button', { name: /Maria Santos/ })
    await vi.waitFor(() => expect(more.querySelector('.count')).toHaveTextContent('1'))
  })

  it('closes Settings back to the page it was opened from', async () => {
    const user = await signedIn()
    await user.click(tab('nav.sales'))
    await user.click(screen.getByRole('button', { name: /Maria Santos/ }))
    await user.click(menu().getByRole('button', { name: t('nav.settings') }))
    await user.click(await screen.findByRole('button', { name: t('settings.close') }))
    expect(await screen.findByText(t('sales.title'))).toBeInTheDocument()
  })

  it('has dark mode and language under Settings, Appearance', async () => {
    const user = await signedIn()
    await user.click(screen.getByRole('button', { name: /Maria Santos/ }))
    await user.click(menu().getByRole('button', { name: t('nav.settings') }))
    await user.click(await screen.findByRole('button', { name: t('settings.appearance') }))
    expect(screen.getByRole('switch', { name: t('theme.dark') })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Filipino' })).toBeInTheDocument()
  })
})
