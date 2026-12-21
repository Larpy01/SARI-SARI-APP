import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { receiveStock, saveProduct, type Ctx, type ProductInput } from '../commands'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import ProductsScreen from './ProductsScreen'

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

type User = ReturnType<typeof userEvent.setup>

async function fillOption(user: User, n: number, label: string, pieces: string, price: string) {
  const labelInput = screen.getByLabelText(`${t('product.optionLabel')} ${n}`)
  await user.clear(labelInput)
  await user.type(labelInput, label)
  const piecesInput = screen.getByLabelText(`${t('product.optionPieces')} ${n}`)
  await user.clear(piecesInput)
  await user.type(piecesInput, pieces)
  await user.type(screen.getByLabelText(`${t('product.optionPrice')} ${n}`), price)
}

describe('ProductsScreen', () => {
  it('lets the owner add a product and shows it in the list', async () => {
    const user = userEvent.setup()
    render(<ProductsScreen ctx={owner} />)
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    await user.type(screen.getByLabelText(t('product.name')), 'Coke 1.5L')
    await fillOption(user, 1, 'Bottle', '1', '75')
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    expect(await screen.findByText('Coke 1.5L')).toBeInTheDocument()
    expect(await screen.findByText('₱75.00')).toBeInTheDocument()
  })

  it('refuses an empty name and records nothing', async () => {
    const user = userEvent.setup()
    render(<ProductsScreen ctx={owner} />)
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    expect(await screen.findByText(t('product.nameRequired'))).toBeInTheDocument()
    expect(await db.events.count()).toBe(0)
  })

  it('saves two sell options on one product (pack breaking)', async () => {
    const user = userEvent.setup()
    render(<ProductsScreen ctx={owner} />)
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    await user.type(screen.getByLabelText(t('product.name')), 'Marlboro')
    await fillOption(user, 1, 'Stick', '1', '8')
    await user.click(screen.getByRole('button', { name: t('product.addOption') }))
    await fillOption(user, 2, 'Pack of 20', '20', '150')
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    await screen.findByText('Marlboro')
    const [saved] = await db.products.toArray()
    expect(saved.sellOptions.map((o) => [o.label, o.pieces, o.priceCentavos])).toEqual([
      ['Stick', 1, 800],
      ['Pack of 20', 20, 15000],
    ])
  })

  it('disables price and cost for a cashier editing an existing product, not a new one', async () => {
    await saveProduct(owner, coke)
    await receiveStock(owner, 'p1', 5)
    const user = userEvent.setup()
    render(<ProductsScreen ctx={cashier} />)
    const row = (await screen.findByText('Coke 1.5L')).closest('li') as HTMLElement
    await user.click(within(row).getByRole('button', { name: new RegExp(t('product.edit')) }))
    expect(screen.getByLabelText(t('product.cost'))).toBeDisabled()
    expect(screen.getByLabelText(`${t('product.optionPrice')} 1`)).toBeDisabled()
    expect(screen.getByLabelText(t('product.name'))).toBeEnabled()
    await user.click(screen.getByRole('button', { name: t('product.cancel') }))
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    expect(screen.getByLabelText(t('product.cost'))).toBeEnabled()
    expect(screen.getByLabelText(`${t('product.optionPrice')} 1`)).toBeEnabled()
  })
})
