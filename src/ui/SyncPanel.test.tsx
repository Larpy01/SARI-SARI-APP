import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { recordEvent } from '../db/record'
import { openStoreDb, type StoreDb } from '../db/schema'
import { markPushed } from '../db/syncModel'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import { SyncContext, type SyncState } from '../sync/context'
import { productPayload, salePayload } from '../test/fixtures'
import SyncPanel from './SyncPanel'

let db: StoreDb
beforeEach(() => {
  db = openStoreDb('test-' + newId())
})
afterEach(() => db.close())

const state = (over: Partial<SyncState> = {}): SyncState => ({
  running: false,
  outcome: null,
  lastSyncAt: null,
  syncNow: vi.fn(),
  ...over,
})
const show = (value: SyncState, role: 'owner' | 'cashier' = 'cashier') =>
  render(
    <SyncContext.Provider value={value}>
      <SyncPanel db={db} user={{ id: 'u1', role }} />
    </SyncContext.Provider>,
  )

it('says never before the first sync and syncs on request', async () => {
  const value = state()
  show(value)
  expect(screen.getByText(t('sync.lastNever'))).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: t('sync.now') }))
  expect(value.syncNow).toHaveBeenCalled()
})

it('shows the last time and disables the button while running', () => {
  show(state({ running: true, lastSyncAt: '2026-12-31T02:00:00.000Z' }))
  expect(screen.queryByText(t('sync.lastNever'))).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: t('sync.running') })).toBeDisabled()
})

it('counts what waits for another user', async () => {
  await recordEvent(db, { type: 'sale.created', payload: salePayload(), userId: 'u2' })
  show(state())
  expect(await screen.findByText(t('sync.others', { n: 1 }))).toBeInTheDocument()
})

it.each([-3, 3])('warns when the clock is off by %i minutes', async (minutes) => {
  await db.meta.put({ key: 'clockSkewMs', value: minutes * 60_000 })
  show(state())
  expect(await screen.findByText(t('sync.clock', { n: 3 }))).toBeInTheDocument()
})

it('does not warn about one minute', async () => {
  await db.meta.put({ key: 'clockSkewMs', value: 60_000 })
  await recordEvent(db, { type: 'sale.created', payload: salePayload(), userId: 'u2' })
  show(state())
  await screen.findByText(t('sync.others', { n: 1 }))
  expect(screen.queryByText(t('sync.clock', { n: 1 }))).not.toBeInTheDocument()
})

it('asks a signed-out person to sign in again', () => {
  show(state({ outcome: { status: 'signed_out', waitingForOthers: 0, clockSkewMs: null } }))
  expect(screen.getByText(t('sync.signedOut'))).toBeInTheDocument()
})

it('says when a device still holds test data, and offers the owner a way out', () => {
  const outcome = { status: 'needs_fresh' as const, waitingForOthers: 0, clockSkewMs: null }
  show(state({ outcome }), 'owner')
  expect(screen.getByText(t('sync.needsFresh'))).toBeInTheDocument()
  expect(screen.getByRole('button', { name: t('maint.fresh') })).toBeInTheDocument()
})

it('lists refused records in plain words until dismissed, without cost', async () => {
  const sale = await recordEvent(db, {
    type: 'sale.created',
    payload: salePayload({ receiptNo: 'R-7' }),
    userId: 'u1',
  })
  const edit = await recordEvent(db, {
    type: 'product.saved',
    payload: productPayload({ name: 'Coke', costCentavos: 1234 }),
    userId: 'u1',
  })
  await markPushed(db, [
    { id: sale.id, status: 'rejected', reason: 'invalid' },
    { id: edit.id, status: 'rejected', reason: 'forbidden_price' },
  ])
  const first = show(state())
  expect(await screen.findByText(t('attention.sale', { no: 'R-7' }))).toBeInTheDocument()
  expect(screen.getByText(t('attention.product', { name: 'Coke' }))).toBeInTheDocument()
  expect(screen.getByText(t('attention.reason.invalid'))).toBeInTheDocument()
  expect(screen.getByText(t('attention.reason.forbidden_price'))).toBeInTheDocument()
  expect(first.container.textContent).not.toContain('12.34')
  for (const button of screen.getAllByRole('button', { name: t('attention.dismiss') }))
    await userEvent.click(button)
  first.unmount()
  show(state())
  await screen.findByText(t('sync.lastNever'))
  expect(screen.queryByText(t('attention.title'))).not.toBeInTheDocument()
  expect(await db.events.count()).toBe(2)
})
