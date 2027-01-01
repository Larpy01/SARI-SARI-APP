import { parsePayload } from './events'

const validProduct = {
  productId: 'p1',
  name: 'Coke 1.5L',
  barcodes: ['4800123456789'],
  sellOptions: [{ id: 'o1', label: 'Bottle', pieces: 1, priceCentavos: 7500 }],
  costCentavos: 6000,
  reorderLevel: 5,
  ageRestricted: false,
  active: true,
  photoId: null,
}

const validSale = {
  saleId: 's1',
  receiptNo: 'AB12-20261220-0001',
  lines: [
    {
      productId: 'p1',
      optionId: 'o1',
      name: 'Coke 1.5L',
      label: 'Bottle',
      pieces: 1,
      qty: 2,
      unitPriceCentavos: 7500,
    },
  ],
  totalCentavos: 15000,
  payment: { method: 'cash' as const, tenderedCentavos: 20000 },
}

describe('parsePayload', () => {
  it('accepts a valid product and a valid sale', () => {
    expect(() => parsePayload('product.saved', validProduct)).not.toThrow()
    expect(() => parsePayload('sale.created', validSale)).not.toThrow()
  })

  it('rejects a product with no sell options', () => {
    expect(() => parsePayload('product.saved', { ...validProduct, sellOptions: [] })).toThrow()
  })

  it('rejects a negative price', () => {
    const sellOptions = [{ id: 'a', label: 'Piece', pieces: 1, priceCentavos: -1 }]
    expect(() => parsePayload('product.saved', { ...validProduct, sellOptions })).toThrow()
  })

  it('rejects fractional pieces', () => {
    expect(() => parsePayload('stock.received', { productId: 'p', pieces: 1.5 })).toThrow()
  })

  it('rejects a zero stock adjustment', () => {
    const payload = { productId: 'p', deltaPieces: 0, reason: 'count' }
    expect(() => parsePayload('stock.adjusted', payload)).toThrow()
  })

  it('requires a reference for online payments', () => {
    const payment = { method: 'online', wallet: 'gcash' }
    expect(() => parsePayload('sale.created', { ...validSale, payment })).toThrow()
  })

  it('requires the total to equal the sum of the lines', () => {
    expect(() => parsePayload('sale.created', { ...validSale, totalCentavos: 1 })).toThrow()
  })

  it('returns the parsed payload', () => {
    expect(parsePayload('stock.received', { productId: 'p', pieces: 20 })).toEqual({
      productId: 'p',
      pieces: 20,
    })
  })

  it('accepts the sell-at-zero setting and a void', () => {
    expect(() =>
      parsePayload('settings.changed', { key: 'allowSellAtZero', value: false }),
    ).not.toThrow()
    expect(() => parsePayload('sale.voided', { saleId: 's1', reason: 'wrong item' })).not.toThrow()
  })
})

describe('limits the server depends on', () => {
  const option = { id: 'a', label: 'Piece', pieces: 1, priceCentavos: 100 }
  const product = {
    productId: 'p',
    name: 'Coke',
    barcodes: [],
    sellOptions: [option],
    costCentavos: null,
    reorderLevel: 0,
    ageRestricted: false,
    active: true,
    photoId: null,
  }

  it('refuses two sell options with one id', () => {
    const twice = { ...product, sellOptions: [option, option] }
    expect(() => parsePayload('product.saved', twice)).toThrow()
  })

  it('refuses an id too long for a database index', () => {
    const long = 'x'.repeat(101)
    expect(() => parsePayload('stock.received', { productId: long, pieces: 1 })).toThrow()
    expect(() => parsePayload('sale.voided', { saleId: long, reason: 'x' })).toThrow()
  })
})
