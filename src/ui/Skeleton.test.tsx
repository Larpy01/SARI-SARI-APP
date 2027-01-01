import { render, screen, waitForElementToBeRemoved } from '@testing-library/react'
import App from '../App'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import { makeFakeApi } from '../test/fakeApi'
import ProductsScreen from './ProductsScreen'
import SalesList from './SalesList'
import SellScreen from './SellScreen'
import StockScreen from './StockScreen'

let db: StoreDb
beforeEach(() => {
  db = openStoreDb('test-' + newId())
})
afterEach(() => db.close())

const ctx = () => ({ db, user: { id: 'u', role: 'owner' as const } })
const loading = () => screen.queryByRole('status', { name: t('session.loading') })

it.each([
  ['sell', () => <SellScreen ctx={ctx()} />],
  ['products', () => <ProductsScreen ctx={ctx()} />],
  ['stock', () => <StockScreen ctx={ctx()} />],
  ['sales', () => <SalesList ctx={ctx()} />],
])('shows placeholders while %s loads, then removes them', async (_, make) => {
  render(make())
  expect(loading()).toBeInTheDocument()
  await waitForElementToBeRemoved(loading)
})

it('shows placeholders while the app opens', () => {
  render(<App open={() => db} api={makeFakeApi()} />)
  expect(loading()).toBeInTheDocument()
})
