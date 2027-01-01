import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { recordEvent } from '../db/record'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import { salePayload } from '../test/fixtures'
import MaintenancePanel from './MaintenancePanel'

let db: StoreDb
beforeEach(() => {
  db = openStoreDb('test-' + newId())
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  db.close()
})

it('needs a backup and DELETE before it empties the device', async () => {
  await recordEvent(db, { type: 'sale.created', payload: salePayload(), userId: 'u1' })
  render(<MaintenancePanel db={db} />)
  const button = screen.getByRole('button', { name: t('maint.fresh') })
  expect(await screen.findByText(t('maint.unsent', { n: 1 }))).toBeInTheDocument()
  await userEvent.type(screen.getByLabelText(t('maint.type')), 'DELETE')
  expect(button).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: t('maint.download') }))
  await waitFor(() => expect(button).toBeEnabled())
  await userEvent.clear(screen.getByLabelText(t('maint.type')))
  expect(button).toBeDisabled()
  await userEvent.type(screen.getByLabelText(t('maint.type')), 'DELETE')
  await userEvent.click(button)
  expect(await screen.findByText(t('maint.done'))).toBeInTheDocument()
  expect(await db.events.count()).toBe(0)
})
