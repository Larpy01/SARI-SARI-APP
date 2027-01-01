import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import { SessionProvider } from '../session/SessionProvider'
import { saveSession } from '../session/store'
import { cashierSession, makeFakeApi, ownerSession } from '../test/fakeApi'
import type { Session } from '../api/types'
import SettingsScreen from './SettingsScreen'

let db: StoreDb

beforeEach(() => {
  db = openStoreDb('test-' + newId())
})

afterEach(() => db.close())

async function renderFor(session: Session) {
  await saveSession(db, session)
  const api = makeFakeApi({ listUsers: async () => [], listDevices: async () => [] })
  render(
    <SessionProvider db={db} api={api} onTokenChange={() => {}}>
      <SettingsScreen ctx={{ db, user: { id: session.user.id, role: session.user.role } }} />
    </SessionProvider>,
  )
  await screen.findByRole('heading', { name: t('account.title') })
}

describe('SettingsScreen', () => {
  it('shows the Users and Devices panels to the owner', async () => {
    await renderFor(ownerSession)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: t('users.title') }))
    expect(await screen.findByRole('heading', { name: t('users.title') })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('devices.title') }))
    expect(await screen.findByRole('heading', { name: t('devices.title') })).toBeInTheDocument()
  })

  it('does not render them for a cashier', async () => {
    await renderFor(cashierSession)
    expect(screen.queryByRole('heading', { name: t('users.title') })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: t('devices.title') })).not.toBeInTheDocument()
  })

  it('lets a cashier open Sync, without the backup panel', async () => {
    await renderFor(cashierSession)
    await userEvent.click(screen.getByRole('button', { name: t('sync.title') }))
    expect(await screen.findByRole('heading', { name: t('sync.title') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('maint.fresh') })).not.toBeInTheDocument()
  })
})
