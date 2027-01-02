import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { countMoney, saveFees, saveLoadDiscount } from '../commands/money'
import type { Ctx } from '../commands'
import { balanceOf } from '../db/money'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'
import CashScreen from './CashScreen'
import MoneySettings from './MoneySettings'

let db: StoreDb
let owner: Ctx
let cashier: Ctx
beforeEach(() => {
  db = openStoreDb('test-' + newId())
  owner = { db, user: { id: 'o', role: 'owner' } }
  cashier = { db, user: { id: 'c', role: 'cashier' } }
})
afterEach(() => db.close())

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (label: string) => screen.getByLabelText(label)
const type = async (label: string, text: string) => {
  await userEvent.clear(field(label))
  await userEvent.type(field(label), text)
}
const events = async (kind: string) => (await db.events.toArray()).filter((e) => e.type === kind)
const open = async (ctx: Ctx, tab: 'cash.tabInOut' | 'cash.tabLoad') => {
  render(<CashScreen ctx={ctx} />)
  await click(t(tab))
}

it('fills in the fee and records a cash-in', async () => {
  await open(cashier, 'cash.tabInOut')
  await type(t('cash.amount'), '600')
  expect(field(t('cash.fee'))).toHaveValue('20')
  await type(t('cash.reference'), 'R1')
  await click(t('cash.saveEntry'))
  expect(await screen.findByText(t('cash.entrySaved'))).toBeInTheDocument()
  expect(await balanceOf(db, 'drawer')).toBe(62_000)
  expect(await balanceOf(db, 'gcash')).toBe(-60_000)
})

it('records a cash-out, with the fee into the drawer', async () => {
  await open(cashier, 'cash.tabInOut')
  await click(t('cash.out'))
  await type(t('cash.amount'), '1000')
  await type(t('cash.reference'), 'R2')
  await click(t('cash.saveEntry'))
  expect(await screen.findByText(t('cash.entrySaved'))).toBeInTheDocument()
  expect(await balanceOf(db, 'drawer')).toBe(-98_000)
  expect(await balanceOf(db, 'gcash')).toBe(100_000)
})

it('needs a reference, and a typed fee above the chart', async () => {
  await open(cashier, 'cash.tabInOut')
  await type(t('cash.amount'), '10001')
  expect(field(t('cash.fee'))).toHaveValue('')
  await click(t('cash.saveEntry'))
  expect(await screen.findByRole('alert')).toHaveTextContent(t('cash.fillEntry'))
  expect(await events('cash.entry')).toHaveLength(0)
})

it('uses the chart the owner saved for that wallet only', async () => {
  await saveFees(owner, 'maya', [{ upToCentavos: 100_000, feeCentavos: 500 }])
  await open(cashier, 'cash.tabInOut')
  await type(t('cash.amount'), '100')
  expect(field(t('cash.fee'))).toHaveValue('10')
  await userEvent.selectOptions(field(t('cash.wallet')), 'maya')
  expect(field(t('cash.fee'))).toHaveValue('5')
})

it('charges other wallets by the saved GCash chart', async () => {
  await saveFees(owner, 'gcash', [{ upToCentavos: 100_000, feeCentavos: 700 }])
  await open(cashier, 'cash.tabInOut')
  await userEvent.selectOptions(field(t('cash.wallet')), 'other')
  await type(t('cash.amount'), '100')
  await screen.findByDisplayValue('7')
})

it('shows wallet balances to the owner only', async () => {
  await countMoney(owner, 'gcash', 500_000)
  await open(cashier, 'cash.tabInOut')
  expect(screen.queryByText(formatPeso(500_000))).not.toBeInTheDocument()
})

it('sells load at the discounted cost without showing the cost', async () => {
  await countMoney(owner, 'load', 50_000)
  await saveLoadDiscount(owner, 5)
  await open(cashier, 'cash.tabLoad')
  await type(t('load.network'), 'Globe')
  await type(t('load.face'), '100')
  await type(t('load.price'), '105')
  await click(t('load.sell'))
  expect(await screen.findByText(t('load.sold'))).toBeInTheDocument()
  const [sale] = await events('load.sale')
  expect(sale.payload).toMatchObject({ costCentavos: 9_500 })
  expect(await balanceOf(db, 'load')).toBe(40_000)
  expect(await balanceOf(db, 'drawer')).toBe(10_500)
  expect(screen.queryByText(formatPeso(9_500))).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: t('load.topUp') })).not.toBeInTheDocument()
})

it('warns when there is not enough load, and still allows the sale', async () => {
  await countMoney(owner, 'load', 5_000)
  await open(cashier, 'cash.tabLoad')
  await type(t('load.face'), '100')
  expect(await screen.findByText(t('load.low'))).toBeInTheDocument()
  expect(screen.getByRole('button', { name: t('load.sell') })).toBeEnabled()
})

it('lets the owner top up from the drawer', async () => {
  await open(owner, 'cash.tabLoad')
  await type(t('load.topUpFace'), '1000')
  await type(t('load.topUpPaid'), '950')
  await userEvent.selectOptions(field(t('load.paidFrom')), 'drawer')
  await click(t('load.topUp'))
  expect(await screen.findByText(t('load.toppedUp'))).toBeInTheDocument()
  expect(await balanceOf(db, 'load')).toBe(100_000)
  expect(await balanceOf(db, 'drawer')).toBe(-95_000)
})

it('saves a fee chart and a load discount from settings', async () => {
  render(<MoneySettings ctx={owner} />)
  const first = await screen.findByLabelText(t('fees.fee', { n: 1 }))
  await userEvent.clear(first)
  await userEvent.type(first, '15')
  await click(t('fees.save'))
  expect(await screen.findByText(t('fees.saved'))).toBeInTheDocument()
  expect((await db.settings.get('fees:gcash'))?.value).toMatchObject({ 0: { feeCentavos: 1_500 } })
  expect(await db.settings.get('fees:maya')).toBeUndefined()

  await type(t('load.discount'), '4.5')
  await click(t('load.saveDiscount'))
  expect(await screen.findByText(t('load.discountSaved'))).toBeInTheDocument()
  expect((await db.settings.get('loadDiscount'))?.value).toBe(4.5)
})

it('drops the saved message once the next entry is being typed', async () => {
  await open(cashier, 'cash.tabLoad')
  await type(t('load.network'), 'Globe')
  await type(t('load.face'), '100')
  await type(t('load.price'), '105')
  await click(t('load.sell'))
  expect(await screen.findByText(t('load.sold'))).toBeInTheDocument()
  await userEvent.type(field(t('load.network')), 'S')
  expect(screen.queryByText(t('load.sold'))).not.toBeInTheDocument()
})
