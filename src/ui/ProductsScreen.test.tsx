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

  it('disables price and hides cost for a cashier editing an existing product, not a new one', async () => {
    await saveProduct(owner, coke)
    await receiveStock(owner, 'p1', 5)
    const user = userEvent.setup()
    render(<ProductsScreen ctx={cashier} />)
    const row = (await screen.findByText('Coke 1.5L')).closest('li') as HTMLElement
    await user.click(within(row).getByRole('button', { name: new RegExp(t('product.edit')) }))
    expect(screen.queryByLabelText(t('product.cost'))).not.toBeInTheDocument()
    expect(screen.getByLabelText(`${t('product.optionPrice')} 1`)).toBeDisabled()
    expect(screen.getByLabelText(t('product.name'))).toBeEnabled()
    await user.click(screen.getByRole('button', { name: t('product.cancel') }))
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    expect(screen.queryByLabelText(t('product.cost'))).not.toBeInTheDocument()
    expect(screen.getByLabelText(`${t('product.optionPrice')} 1`)).toBeEnabled()
  })
})

describe('ProductForm sell options', () => {
  async function openNewProduct(user: User, ctx: Ctx = owner) {
    render(<ProductsScreen ctx={ctx} />)
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    await user.type(screen.getByLabelText(t('product.name')), 'Coke 1.5L')
  }

  it('says which option is missing a price', async () => {
    const user = userEvent.setup()
    await openNewProduct(user)
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    expect(await screen.findByText(t('product.optionNeedsPrice', { n: 1 }))).toBeInTheDocument()
    expect(await db.events.count()).toBe(0)
  })

  it('says which option is missing a name', async () => {
    const user = userEvent.setup()
    await openNewProduct(user)
    await user.type(screen.getByLabelText(`${t('product.optionPrice')} 1`), '75')
    await user.click(screen.getByRole('button', { name: t('product.addOption') }))
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    expect(await screen.findByText(t('product.optionNeedsName', { n: 2 }))).toBeInTheDocument()
  })

  it('says when pieces is not a whole number', async () => {
    const user = userEvent.setup()
    await openNewProduct(user)
    await user.type(screen.getByLabelText(`${t('product.optionPrice')} 1`), '75')
    const pieces = screen.getByLabelText(`${t('product.optionPieces')} 1`)
    await user.clear(pieces)
    await user.type(pieces, '0')
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    expect(await screen.findByText(t('product.optionNeedsPieces', { n: 1 }))).toBeInTheDocument()
  })

  it('removes an extra option, then saves', async () => {
    const user = userEvent.setup()
    await openNewProduct(user)
    await user.type(screen.getByLabelText(`${t('product.optionPrice')} 1`), '75')
    await user.click(screen.getByRole('button', { name: t('product.addOption') }))
    expect(screen.getByLabelText(`${t('product.optionLabel')} 2`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('product.removeOption', { n: 2 }) }))
    expect(screen.queryByLabelText(`${t('product.optionLabel')} 2`)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    await screen.findByText('₱75.00')
    const [saved] = await db.products.toArray()
    expect(saved.sellOptions).toHaveLength(1)
  })

  it('offers no remove button when there is only one option', async () => {
    const user = userEvent.setup()
    await openNewProduct(user)
    expect(
      screen.queryByRole('button', { name: t('product.removeOption', { n: 1 }) }),
    ).not.toBeInTheDocument()
  })

  it('does not let a cashier remove an option from an existing product', async () => {
    await saveProduct(owner, {
      ...coke,
      sellOptions: [
        { id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 7500 },
        { id: 'o2', label: 'Case', pieces: 12, priceCentavos: 80000 },
      ],
    })
    const user = userEvent.setup()
    render(<ProductsScreen ctx={cashier} />)
    const row = (await screen.findByText('Coke 1.5L')).closest('li') as HTMLElement
    await user.click(within(row).getByRole('button', { name: new RegExp(t('product.edit')) }))
    expect(screen.getByRole('button', { name: t('product.removeOption', { n: 2 }) })).toBeDisabled()
  })
})

describe('ProductForm category', () => {
  it('is a dropdown, and the chosen category is saved', async () => {
    const user = userEvent.setup()
    render(<ProductsScreen ctx={owner} />)
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    const category = screen.getByLabelText(t('product.category'))
    expect(category.tagName).toBe('SELECT')
    await user.type(screen.getByLabelText(t('product.name')), 'Coke 1.5L')
    await user.selectOptions(category, t('category.softdrinks'))
    await user.type(screen.getByLabelText(`${t('product.optionPrice')} 1`), '75')
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    await screen.findByText('₱75.00')
    const [saved] = await db.products.toArray()
    expect(saved.category).toBe('softdrinks')
  })

  it('leaves the category empty when none is chosen', async () => {
    const user = userEvent.setup()
    render(<ProductsScreen ctx={owner} />)
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    await user.type(screen.getByLabelText(t('product.name')), 'Mystery')
    await user.type(screen.getByLabelText(`${t('product.optionPrice')} 1`), '10')
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    await screen.findByText('₱10.00')
    expect((await db.products.toArray())[0].category).toBeUndefined()
  })

  it('keeps an older typed category visible when editing', async () => {
    await saveProduct(owner, { ...coke, category: 'Drinks' })
    const user = userEvent.setup()
    render(<ProductsScreen ctx={owner} />)
    const row = (await screen.findByText('Coke 1.5L')).closest('li') as HTMLElement
    await user.click(within(row).getByRole('button', { name: new RegExp(t('product.edit')) }))
    expect(screen.getByLabelText(t('product.category'))).toHaveValue('Drinks')
  })

  it('accepts a price typed as 12.5 or ₱1,250.50', async () => {
    const user = userEvent.setup()
    render(<ProductsScreen ctx={owner} />)
    await user.click(screen.getByRole('button', { name: t('product.add') }))
    await user.type(screen.getByLabelText(t('product.name')), 'Rice sack')
    await user.type(screen.getByLabelText(`${t('product.optionPrice')} 1`), '₱1,250.50')
    await user.type(screen.getByLabelText(t('product.cost')), '12.5')
    await user.click(screen.getByRole('button', { name: t('product.save') }))
    await screen.findByText('₱1,250.50')
    const [saved] = await db.products.toArray()
    expect(saved.sellOptions[0].priceCentavos).toBe(125050)
    expect(saved.costCentavos).toBe(1250)
  })
})
