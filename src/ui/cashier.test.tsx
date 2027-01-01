import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { saveProduct, type Ctx, type ProductInput } from '../commands'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import ProductsScreen from './ProductsScreen'
import SalesList from './SalesList'

let db: StoreDb
let owner: Ctx
let cashier: Ctx

beforeEach(() => {
  db = openStoreDb('test-' + newId())
  owner = { db, user: { id: 'owner1', role: 'owner' } }
  cashier = { db, user: { id: 'cash1', role: 'cashier' } }
})

afterEach(() => db.close())

const coke: ProductInput = {
  productId: 'p1',
  name: 'Coke 1.5L',
  barcodes: [],
  sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 7500 }],
  costCentavos: 6000,
  reorderLevel: 0,
  ageRestricted: false,
  active: true,
  photoId: null,
}

it('hides the cost from a cashier and keeps it when they save', async () => {
  await saveProduct(owner, coke)
  render(<ProductsScreen ctx={cashier} />)
  await userEvent.click(await screen.findByRole('button', { name: /Coke 1.5L/ }))
  expect(screen.queryByLabelText(t('product.cost'))).not.toBeInTheDocument()
  await userEvent.type(screen.getByLabelText(t('product.name')), ' PET')
  await userEvent.click(screen.getByRole('button', { name: t('product.save') }))
  expect(await screen.findByText('Coke 1.5L PET')).toBeInTheDocument()
  expect((await db.products.get('p1'))?.costCentavos).toBe(6000)
})

it('gives a cashier today’s sales only', () => {
  render(<SalesList ctx={cashier} />)
  expect(screen.queryByRole('group', { name: t('sales.day') })).not.toBeInTheDocument()
  expect(document.querySelector('input[type="date"]')).toBeNull()
})

it('lets the owner pick an earlier day', () => {
  render(<SalesList ctx={owner} />)
  expect(screen.getByRole('group', { name: t('sales.day') })).toBeInTheDocument()
  expect(document.querySelector('input[type="date"]')).not.toBeNull()
})
