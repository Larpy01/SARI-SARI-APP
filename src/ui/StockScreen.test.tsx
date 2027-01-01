import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { adjustStock, receiveStock, saveProduct, type Ctx, type ProductInput } from '../commands'
import { recordEvent } from '../db/record'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import StockScreen from './StockScreen'

let db: StoreDb
let owner: Ctx
let cashier: Ctx

beforeEach(() => {
  db = openStoreDb('test-' + newId())
  owner = { db, user: { id: 'owner1', role: 'owner' } }
  cashier = { db, user: { id: 'cash1', role: 'cashier' } }
})

afterEach(() => db.close())

const marlboro: ProductInput = {
  productId: 'p1',
  name: 'Marlboro',
  barcodes: [],
  sellOptions: [
    { id: 'o1', label: 'Stick', pieces: 1, priceCentavos: 800 },
    { id: 'o2', label: 'Pack of 20', pieces: 20, priceCentavos: 15000 },
  ],
  costCentavos: null,
  reorderLevel: 0,
  ageRestricted: true,
  active: true,
  photoId: null,
}

describe('StockScreen', () => {
  it('receives packs as pieces', async () => {
    await saveProduct(owner, marlboro)
    const user = userEvent.setup()
    render(<StockScreen ctx={cashier} />)
    await user.selectOptions(await screen.findByLabelText(t('stock.receiveOption')), 'o2')
    await user.type(screen.getByLabelText(t('stock.receiveQty')), '2')
    await user.click(screen.getByRole('button', { name: t('stock.receiveButton') }))
    expect(await screen.findByText(t('stock.available', { n: 40 }))).toBeInTheDocument()
  })

  it('shows 0 available and Stock mismatch when the stored count is below zero', async () => {
    await saveProduct(owner, marlboro)
    await recordEvent(db, {
      type: 'stock.adjusted',
      payload: { productId: 'p1', deltaPieces: -3, reason: 'count' },
      userId: 'owner1',
    })
    render(<StockScreen ctx={owner} />)
    expect(await screen.findByText(t('stock.available', { n: 0 }))).toBeInTheDocument()
    expect(screen.getByText(t('stock.mismatch'))).toBeInTheDocument()
  })

  it('shows Low stock at or below the reorder level', async () => {
    await saveProduct(owner, { ...marlboro, reorderLevel: 5 })
    await receiveStock(owner, 'p1', 4)
    render(<StockScreen ctx={owner} />)
    expect(await screen.findByText(t('stock.low'))).toBeInTheDocument()
  })

  it('shows no Low stock badge above the reorder level', async () => {
    await saveProduct(owner, { ...marlboro, reorderLevel: 5 })
    await receiveStock(owner, 'p1', 6)
    render(<StockScreen ctx={owner} />)
    await screen.findByText(t('stock.available', { n: 6 }))
    expect(screen.queryByText(t('stock.low'))).not.toBeInTheDocument()
  })

  it('hides the count form from a cashier', async () => {
    await saveProduct(owner, marlboro)
    render(<StockScreen ctx={cashier} />)
    await screen.findByLabelText(t('stock.receiveQty'))
    expect(screen.queryByLabelText(t('stock.countedPieces'))).not.toBeInTheDocument()
  })

  it('lets the owner count 12 against 17 and records the count', async () => {
    await saveProduct(owner, marlboro)
    await receiveStock(owner, 'p1', 20)
    await adjustStock(owner, 'p1', 17, 'count')
    const user = userEvent.setup()
    render(<StockScreen ctx={owner} />)
    await screen.findByText(t('stock.available', { n: 17 }))
    await user.type(screen.getByLabelText(t('stock.countedPieces')), '12')
    await user.click(screen.getByRole('button', { name: t('stock.countButton') }))
    expect(await screen.findByText(t('stock.available', { n: 12 }))).toBeInTheDocument()
    const events = await db.events.toArray()
    const last = events.filter((e) => e.type === 'stock.counted').at(-1)
    expect(last?.payload).toMatchObject({ productId: 'p1', countedPieces: 12 })
  })
})

describe('Stock mismatch help', () => {
  async function mismatched() {
    await saveProduct(owner, marlboro)
    await recordEvent(db, {
      type: 'stock.adjusted',
      payload: { productId: 'p1', deltaPieces: -3, reason: 'count' },
      userId: 'owner1',
    })
  }

  it('tells the owner to count the item', async () => {
    await mismatched()
    render(<StockScreen ctx={owner} />)
    expect(await screen.findByText(t('stock.mismatchOwner'))).toBeInTheDocument()
  })

  it('tells a cashier to ask the owner', async () => {
    await mismatched()
    render(<StockScreen ctx={cashier} />)
    expect(await screen.findByText(t('stock.mismatchCashier'))).toBeInTheDocument()
  })

  it('shows no help when the count is fine', async () => {
    await saveProduct(owner, marlboro)
    await receiveStock(owner, 'p1', 5)
    render(<StockScreen ctx={owner} />)
    await screen.findByText(t('stock.available', { n: 5 }))
    expect(screen.queryByText(t('stock.mismatchOwner'))).not.toBeInTheDocument()
  })
})
