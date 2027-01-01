import { vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  adjustStock,
  checkout,
  receiveStock,
  saveProduct,
  setAllowSellAtZero,
  type Ctx,
  type ProductInput,
} from '../commands'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { today } from '../domain/time'
import { t } from '../i18n/t'
import { addDays } from '../reports/summary'
import SalesList from './SalesList'
import SellScreen from './SellScreen'

let db: StoreDb
let owner: Ctx
let cashier: Ctx

const product = (over: Partial<ProductInput>): ProductInput => ({
  productId: 'p1',
  name: 'Coke 1.5L',
  barcodes: [],
  sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 7500 }],
  costCentavos: null,
  reorderLevel: 0,
  ageRestricted: false,
  active: true,
  photoId: null,
  ...over,
})

beforeEach(async () => {
  db = openStoreDb('test-' + newId())
  owner = { db, user: { id: 'owner1', role: 'owner' } }
  cashier = { db, user: { id: 'cash1', role: 'cashier' } }
  await saveProduct(owner, product({}))
  await saveProduct(
    owner,
    product({
      productId: 'p2',
      name: 'Sprite',
      sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 7000 }],
    }),
  )
  await saveProduct(
    owner,
    product({
      productId: 'p3',
      name: 'Red Horse',
      ageRestricted: true,
      sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 9000 }],
    }),
  )
  for (const id of ['p1', 'p2', 'p3']) await receiveStock(owner, id, 10)
})

afterEach(() => db.close())

const tile = (name: string) => screen.findByRole('button', { name })
const payButton = () => screen.getByRole('button', { name: t('pay.button') })

describe('SellScreen', () => {
  it('adds to the cart and totals it', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    await user.click(await tile('Coke 1.5L'))
    expect(screen.getByTestId('qty-p1-o1')).toHaveTextContent('2')
    expect(screen.getByTestId('cart-total')).toHaveTextContent('₱150.00')
  })

  it('filters tiles by search, ignoring case', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await tile('Sprite')
    await user.type(screen.getByLabelText(t('sell.search')), 'coke')
    expect(screen.getByRole('button', { name: 'Coke 1.5L' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sprite' })).not.toBeInTheDocument()
  })

  it('keeps Pay disabled while the cart is empty', async () => {
    render(<SellScreen ctx={cashier} />)
    await tile('Coke 1.5L')
    expect(payButton()).toBeDisabled()
  })

  it('double_click_pay_records_one_sale (review focus 1)', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    await user.dblClick(payButton())
    expect(await screen.findByText(t('pay.newSale'))).toBeInTheDocument()
    expect(await db.sales.count()).toBe(1)
    expect((await db.stock.get('p1'))?.pieces).toBe(9)
  })

  it('shows change for cash received', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    await user.type(screen.getByLabelText(t('pay.tendered')), '100')
    await user.click(payButton())
    expect(await screen.findByTestId('receipt-change')).toHaveTextContent('₱25.00')
  })

  it('asks to confirm 18+ before an age-restricted sale is saved', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Red Horse'))
    await user.click(payButton())
    expect(await screen.findByText(t('pay.confirm18'))).toBeInTheDocument()
    expect(await db.sales.count()).toBe(0)
    await user.click(screen.getByRole('button', { name: t('pay.confirm18Button') }))
    expect(await screen.findByText(t('pay.newSale'))).toBeInTheDocument()
    expect(await db.sales.count()).toBe(1)
  })

  it('does not let a second Pay tap skip the 18+ confirmation', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Red Horse'))
    await user.click(payButton())
    await user.click(payButton())
    expect(await db.sales.count()).toBe(0)
  })

  it('shows the change or the shortfall before paying', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    const cash = screen.getByLabelText(t('pay.tendered'))
    await user.type(cash, '50')
    expect(screen.getByText(t('pay.short', { amount: '₱25.00' }))).toBeInTheDocument()
    await user.clear(cash)
    await user.type(cash, '100')
    expect(screen.getByText(`${t('pay.change')}: ₱25.00`)).toBeInTheDocument()
  })

  it('adds each tapped bill to the cash received, and can clear it', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    const cash = screen.getByLabelText(t('pay.tendered'))
    await user.click(screen.getByRole('button', { name: '₱20' }))
    await user.click(screen.getByRole('button', { name: '₱20' }))
    expect(cash).toHaveValue('40')
    await user.click(screen.getByRole('button', { name: '₱50' }))
    await user.click(screen.getByRole('button', { name: '₱50' }))
    expect(cash).toHaveValue('140')
    await user.click(screen.getByRole('button', { name: t('pay.clearCash') }))
    expect(cash).toHaveValue('')
  })

  it('adds a product by barcode when Enter is pressed', async () => {
    await saveProduct(owner, product({ barcodes: ['4801234567890'] }))
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await tile('Coke 1.5L')
    await user.type(screen.getByLabelText(t('sell.search')), '4801234567890{Enter}')
    expect(screen.getByTestId('qty-p1-o1')).toHaveTextContent('1')
    expect(screen.getByLabelText(t('sell.search'))).toHaveValue('')
    await user.type(screen.getByLabelText(t('sell.search')), '99999999{Enter}')
    expect(screen.getByText(t('sell.barcodeUnknown', { code: '99999999' }))).toBeInTheDocument()
  })

  it('marks a sold-out tile and blocks it when selling at zero is off', async () => {
    await adjustStock(owner, 'p1', 0, 'count')
    await setAllowSellAtZero(owner, false)
    render(<SellScreen ctx={cashier} />)
    expect(await tile('Coke 1.5L')).toHaveAccessibleDescription(
      expect.stringContaining(t('stock.soldOut')),
    )
    await waitFor(async () => expect(await tile('Coke 1.5L')).toBeDisabled())
  })

  it('shows the receipt with the same details as the sale', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    await user.click(payButton())
    await screen.findByText(t('pay.newSale'))
    const dialog = screen.getByRole('dialog', { name: t('pay.receipt') })
    expect(dialog).toHaveTextContent('Coke 1.5L')
    // The products stay on the screen behind the receipt.
    expect(screen.getByLabelText(t('sell.search'))).toBeInTheDocument()
    for (const label of [t('report.receipt'), t('sales.date'), t('sales.payment'), t('sales.item')])
      expect(screen.getAllByText(label).length).toBeGreaterThan(0)
  })

  it('hides View cart while the cart is on screen', async () => {
    let report: (visible: boolean) => void = () => {}
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          report = (visible) => callback([{ isIntersecting: visible }])
        }
        observe() {}
        disconnect() {}
      },
    )
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    const name = t('sell.viewCart', { n: 1, total: '₱75.00' })
    expect(screen.getByRole('button', { name })).toBeInTheDocument()
    act(() => report(true))
    expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    act(() => report(false))
    expect(screen.getByRole('button', { name })).toBeInTheDocument()
    vi.unstubAllGlobals()
  })

  it('requires a reference for GCash / Maya and records nothing without it', async () => {
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    await user.click(screen.getByRole('button', { name: t('pay.online') }))
    await user.click(payButton())
    expect(await screen.findByText(t('pay.referenceRequired'))).toBeInTheDocument()
    expect(await db.sales.count()).toBe(0)
    await user.type(screen.getByLabelText(t('pay.reference')), 'GC123')
    await user.click(payButton())
    expect(await screen.findByText(t('pay.newSale'))).toBeInTheDocument()
    expect((await db.sales.toArray())[0].payment).toMatchObject({
      method: 'online',
      reference: 'GC123',
    })
  })

  it('shows the available count and records nothing when selling at zero is off', async () => {
    await adjustStock(owner, 'p1', 2, 'count')
    await setAllowSellAtZero(owner, false)
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    for (let i = 0; i < 3; i++) await user.click(await tile('Coke 1.5L'))
    await user.click(payButton())
    expect(
      await screen.findByText(t('pay.insufficient', { n: 2, name: 'Coke 1.5L' })),
    ).toBeInTheDocument()
    expect(await db.sales.count()).toBe(0)
  })

  it('sells below zero when the setting is on', async () => {
    await adjustStock(owner, 'p1', 2, 'count')
    const user = userEvent.setup()
    render(<SellScreen ctx={cashier} />)
    for (let i = 0; i < 3; i++) await user.click(await tile('Coke 1.5L'))
    await user.click(payButton())
    expect(await screen.findByText(t('pay.newSale'))).toBeInTheDocument()
    expect((await db.stock.get('p1'))?.pieces).toBe(-1)
  })
})

describe('SalesList', () => {
  async function oneSale() {
    const user = userEvent.setup()
    const view = render(<SellScreen ctx={cashier} />)
    await user.click(await tile('Coke 1.5L'))
    await user.click(payButton())
    await screen.findByText(t('pay.newSale'))
    view.unmount()
  }

  it('hides Void and the zero-stock switch from a cashier', async () => {
    await oneSale()
    render(<SalesList ctx={cashier} />)
    await screen.findByText(/-0001/)
    expect(screen.queryByRole('button', { name: t('sales.void') })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(t('settings.allowZero'))).not.toBeInTheDocument()
  })

  it('rejects an empty void reason and accepts a real one', async () => {
    await oneSale()
    const user = userEvent.setup()
    render(<SalesList ctx={owner} />)
    await user.click(await screen.findByRole('button', { name: t('sales.void') }))
    await user.click(screen.getByRole('button', { name: t('sales.voidConfirm') }))
    expect(await screen.findByText(t('sales.reasonRequired'))).toBeInTheDocument()
    expect((await db.sales.toArray())[0].voidedAt).toBeNull()
    await user.type(screen.getByLabelText(t('sales.voidReason')), 'wrong item')
    await user.click(screen.getByRole('button', { name: t('sales.voidConfirm') }))
    await user.click(await screen.findByRole('button', { name: t('sales.returnedYes') }))
    expect(await screen.findByText(t('sales.voided'))).toBeInTheDocument()
    expect((await db.stock.get('p1'))?.pieces).toBe(10)
  })

  async function askReturned() {
    const user = userEvent.setup()
    render(<SalesList ctx={owner} />)
    await user.click(await screen.findByRole('button', { name: t('sales.void') }))
    await user.type(screen.getByLabelText(t('sales.voidReason')), 'wrong item')
    await user.click(screen.getByRole('button', { name: t('sales.voidConfirm') }))
    const dialog = await screen.findByRole('dialog', { name: t('sales.returnedTitle') })
    return { user, dialog }
  }

  it('voids without adding stock when the items were not returned', async () => {
    await oneSale()
    const { user } = await askReturned()
    await user.click(screen.getByRole('button', { name: t('sales.returnedNo') }))
    expect(await screen.findByText(t('sales.voided'))).toBeInTheDocument()
    expect((await db.stock.get('p1'))?.pieces).toBe(9)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('records nothing when the question is cancelled', async () => {
    await oneSale()
    const { user, dialog } = await askReturned()
    expect(dialog).not.toHaveTextContent(t('sales.returnedCounted'))
    await user.click(within(dialog).getByRole('button', { name: t('pay.cancel') }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect((await db.sales.toArray())[0].voidedAt).toBeNull()
  })

  it('warns when a sold product was counted after the sale', async () => {
    await oneSale()
    await new Promise((r) => setTimeout(r, 5))
    await adjustStock(owner, 'p1', 10, 'count')
    const { dialog } = await askReturned()
    await waitFor(() => expect(dialog).toHaveTextContent(t('sales.returnedCounted')))
  })

  it('shows the day total and opens the details of a sale', async () => {
    await oneSale()
    const user = userEvent.setup()
    render(<SalesList ctx={owner} />)
    await user.click(await screen.findByRole('button', { name: /-0001/ }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Coke 1.5L')
    expect(dialog).toHaveTextContent('₱75.00')
    expect(screen.getByTestId('sales-total')).toHaveTextContent('₱75.00')
  })

  it('lets the owner switch selling at zero off', async () => {
    const user = userEvent.setup()
    render(<SalesList ctx={owner} />)
    const toggle = await screen.findByLabelText(t('settings.allowZero'))
    expect(toggle).toBeChecked()
    await user.click(toggle)
    expect(await db.settings.get('allowSellAtZero')).toMatchObject({ value: false })
  })
})

describe('SalesList by day', () => {
  const yesterday = () => addDays(today(), -1)

  async function saleYesterday() {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${yesterday()}T12:00:00+08:00`))
    await checkout(cashier, {
      requestId: newId(),
      lines: [{ productId: 'p1', optionId: 'o1', qty: 2 }],
      payment: { method: 'cash', tenderedCentavos: 20000 },
    })
    vi.useRealTimers()
  }

  it("shows yesterday's sales and total", async () => {
    await saleYesterday()
    const user = userEvent.setup()
    render(<SalesList ctx={owner} />)
    expect(await screen.findByText(t('sales.none'))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: t('sales.yesterday') }))
    expect(await screen.findByRole('button', { name: /-0001/ })).toBeInTheDocument()
    expect(screen.getByTestId('sales-total')).toHaveTextContent('₱150.00')
    expect(screen.getByRole('button', { name: t('sales.yesterday') })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(screen.getByRole('button', { name: t('report.today') }))
    expect(await screen.findByText(t('sales.none'))).toBeInTheDocument()
  })

  it('opens any past day from the date field and can void there', async () => {
    await saleYesterday()
    const user = userEvent.setup()
    render(<SalesList ctx={owner} />)
    const field = screen.getByLabelText(t('sales.pickDay'))
    expect(field).toHaveAttribute('max', today())
    fireEvent.change(field, { target: { value: yesterday() } })
    await user.click(await screen.findByRole('button', { name: t('sales.void') }))
    await user.type(screen.getByLabelText(t('sales.voidReason')), 'wrong item')
    await user.click(screen.getByRole('button', { name: t('sales.voidConfirm') }))
    await user.click(await screen.findByRole('button', { name: t('sales.returnedYes') }))
    expect(await screen.findByText(t('sales.voided'))).toBeInTheDocument()
    expect(screen.getByTestId('sales-total')).toHaveTextContent('₱0.00')
  })

  it('goes back to today when the date field is cleared or in the future', async () => {
    render(<SalesList ctx={owner} />)
    const field = screen.getByLabelText(t('sales.pickDay'))
    fireEvent.change(field, { target: { value: '' } })
    expect(field).toHaveValue(today())
    fireEvent.change(field, { target: { value: addDays(today(), 3) } })
    expect(field).toHaveValue(today())
  })
})
