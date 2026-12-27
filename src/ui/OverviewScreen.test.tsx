import { render, screen } from '@testing-library/react'
import { checkout, receiveStock, saveProduct, type Ctx } from '../commands'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import OverviewScreen from './OverviewScreen'

let db: StoreDb
let owner: Ctx

beforeEach(() => {
  db = openStoreDb('test-' + newId())
  owner = { db, user: { id: 'owner1', role: 'owner' } }
})

afterEach(() => db.close())

describe('OverviewScreen', () => {
  it('compares today, 7 days and 30 days, with line, bar and pie charts', async () => {
    await saveProduct(owner, {
      productId: 'p1',
      name: 'Coke',
      barcodes: [],
      sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 2000 }],
      costCentavos: 1500,
      reorderLevel: 0,
      ageRestricted: false,
      active: true,
      photoId: null,
    })
    await receiveStock(owner, 'p1', 10)
    await checkout(owner, {
      requestId: newId(),
      lines: [{ productId: 'p1', optionId: 'o1', qty: 2 }],
      payment: { method: 'cash', tenderedCentavos: 4000 },
    })
    render(<OverviewScreen ctx={owner} />)
    for (const title of ['kpi.day', 'report.week', 'report.month'] as const)
      expect(await screen.findByRole('heading', { name: t(title), level: 3 })).toBeInTheDocument()
    expect(screen.getAllByText(t('kpi.noEarlier')).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: t('chart.productShare') })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: t('report.byPayment') })).toBeInTheDocument()
  })
})
