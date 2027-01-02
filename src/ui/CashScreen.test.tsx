import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { countMoney, withdraw } from '../commands/money'
import type { Ctx } from '../commands'
import { balanceOf } from '../db/money'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'
import CashScreen from './CashScreen'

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
const type = (label: string, text: string) => userEvent.type(screen.getByLabelText(label), text)
const withdrawals = async () =>
  (await db.events.toArray()).filter((e) => e.type === 'cash.withdrawn')

it('records nothing for a withdrawal without a reason', async () => {
  render(<CashScreen ctx={cashier} />)
  await type(t('cash.who'), 'Ben')
  await type(t('cash.amount'), '100')
  await click(t('cash.withdraw'))
  expect(await screen.findByRole('alert')).toHaveTextContent(t('cash.fillAll'))
  expect(await withdrawals()).toHaveLength(0)
})

it('saves a withdrawal and lists it for today', async () => {
  render(<CashScreen ctx={cashier} />)
  await type(t('cash.who'), 'Ben')
  await type(t('cash.amount'), '100')
  await userEvent.selectOptions(screen.getByLabelText(t('cash.reason')), 'allowance')
  await click(t('cash.withdraw'))
  expect(await screen.findByText(formatPeso(10_000))).toBeInTheDocument()
  expect(screen.getByLabelText(t('cash.amount'))).toHaveValue('')
  expect(await balanceOf(db, 'drawer')).toBe(-10_000)
})

it('lets a cashier count without showing what was expected', async () => {
  await countMoney(owner, 'drawer', 100_000)
  await withdraw(owner, { who: 'Ben', amountCentavos: 10_000, reason: 'allowance' })
  render(<CashScreen ctx={cashier} />)
  await type(t('cash.counted'), '850')
  await click(t('cash.saveCount'))
  expect(await screen.findByText(t('cash.countSaved'))).toBeInTheDocument()
  expect(screen.queryByText(t('cash.expectedNow'))).not.toBeInTheDocument()
  expect(screen.queryByText(t('cash.difference'))).not.toBeInTheDocument()
})

it('shows the owner the expected amount and the difference', async () => {
  await countMoney(owner, 'drawer', 100_000)
  await withdraw(owner, { who: 'Ben', amountCentavos: 10_000, reason: 'allowance' })
  await countMoney(owner, 'drawer', 85_000)
  render(<CashScreen ctx={owner} />)
  expect(await screen.findByTestId('cash-expected-at-count')).toHaveTextContent(formatPeso(90_000))
  expect(screen.getByTestId('cash-difference')).toHaveTextContent(formatPeso(-5_000))
  expect(screen.getByTestId('cash-expected-now')).toHaveTextContent(formatPeso(85_000))
})

it('has no difference for the very first count', async () => {
  await countMoney(owner, 'drawer', 100_000)
  render(<CashScreen ctx={owner} />)
  expect(await screen.findByTestId('cash-expected-now')).toHaveTextContent(formatPeso(100_000))
  expect(screen.queryByTestId('cash-difference')).not.toBeInTheDocument()
})

it('keeps a shortage in view after a second count', async () => {
  await countMoney(owner, 'drawer', 100_000)
  await countMoney(cashier, 'drawer', 80_000)
  await countMoney(cashier, 'drawer', 80_000)
  render(<CashScreen ctx={owner} />)
  const recent = await screen.findByRole('list', { name: t('cash.recentCounts') })
  expect(recent).toHaveTextContent(formatPeso(-20_000))
})
