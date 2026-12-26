import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Ctx } from '../commands'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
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
    expect(await screen.findByLabelText(t('sell.search'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('nav.products') }))
    expect(await screen.findByRole('button', { name: t('product.add') })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('nav.stock') }))
    expect(await screen.findByText(t('stock.none'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('nav.sales') }))
    expect(await screen.findByText(t('sales.title'))).toBeInTheDocument()
  })

  it('has a Settings tab that shows the signed-in account', async () => {
    await saveSession(db, ownerSession)
    const user = userEvent.setup()
    render(
      <SessionProvider db={db} api={makeFakeApi()} onTokenChange={() => {}}>
        <Shell ctx={ctx} persist={async () => true} />
      </SessionProvider>,
    )
    await user.click(await screen.findByRole('button', { name: t('nav.settings') }))
    expect(await screen.findByText('Maria Santos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('account.signOut') })).toBeInTheDocument()
  })
})
