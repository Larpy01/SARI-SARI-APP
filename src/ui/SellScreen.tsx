import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { checkout, InsufficientStockError, type Ctx, type PaymentInput } from '../commands'
import type { ProductRow } from '../db/schema'
import type { SellOption } from '../domain/events'
import { newId } from '../domain/ids'
import { formatPeso, pesosToCentavos } from '../domain/money'
import { t } from '../i18n/t'

interface CartItem {
  productId: string
  optionId: string
  qty: number
}

interface Receipt {
  receiptNo: string
  lines: { text: string; totalCentavos: number }[]
  totalCentavos: number
  paidCentavos: number
  changeCentavos: number
}

type Wallet = 'gcash' | 'maya' | 'other'

function ProductPhoto({ ctx, product }: { ctx: Ctx; product: ProductRow }) {
  const photo = useLiveQuery(
    () => (product.photoId ? ctx.db.photos.get(product.photoId) : undefined),
    [ctx.db, product.photoId],
  )
  const url = useMemo(
    () =>
      photo && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(photo.blob) : null,
    [photo],
  )
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )
  if (url) return <img src={url} alt="" />
  return <span className="tile-initial">{product.name.slice(0, 1).toUpperCase()}</span>
}

const sameLine = (a: CartItem, productId: string, optionId: string) =>
  a.productId === productId && a.optionId === optionId

export default function SellScreen({ ctx }: { ctx: Ctx }) {
  const products = useLiveQuery(
    async () => (await ctx.db.products.orderBy('name').toArray()).filter((p) => p.active),
    [ctx.db],
  )
  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    searchInput.current?.focus()
  }, [])

  const [cart, setCart] = useState<CartItem[]>([])
  const [requestId, setRequestId] = useState<string | null>(null)
  const [method, setMethod] = useState<'cash' | 'online'>('cash')
  const [tendered, setTendered] = useState('')
  const [wallet, setWallet] = useState<Wallet>('gcash')
  const [reference, setReference] = useState('')
  const [askAge, setAskAge] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const [receipt, setReceipt] = useState<Receipt | null>(null)

  const quickTender = [50, 100, 200, 500]

  if (!products) return null
  const byId = new Map(products.map((p) => [p.productId, p]))
  const lookup = (item: CartItem) => {
    const product = byId.get(item.productId)
    const option = product?.sellOptions.find((o) => o.id === item.optionId)
    return product && option ? { product, option } : null
  }
  const lineName = (p: ProductRow, o: SellOption) =>
    p.sellOptions.length > 1 ? `${p.name} – ${o.label}` : p.name
  const totalCentavos = cart.reduce((sum, item) => {
    const found = lookup(item)
    return sum + (found ? found.option.priceCentavos * item.qty : 0)
  }, 0)

  function changeQty(productId: string, optionId: string, delta: number) {
    setError('')
    const next = cart
      .map((item) =>
        sameLine(item, productId, optionId) ? { ...item, qty: item.qty + delta } : item,
      )
      .filter((item) => item.qty > 0)
    if (cart.length === 0 && next.length > 0) setRequestId(newId())
    if (next.length === 0) setRequestId(null)
    setCart(next)
  }

  function addItem(productId: string, optionId: string) {
    if (cart.some((item) => sameLine(item, productId, optionId)))
      return changeQty(productId, optionId, 1)
    setError('')
    if (cart.length === 0) setRequestId(newId())
    setCart([...cart, { productId, optionId, qty: 1 }])
  }

  async function pay() {
    if (pendingRef.current || !requestId || cart.length === 0) return
    pendingRef.current = true
    setPending(true)
    setError('')
    try {
      let payment: PaymentInput
      let paidCentavos = totalCentavos
      if (method === 'cash') {
        const tenderedCentavos = tendered.trim() === '' ? totalCentavos : pesosToCentavos(tendered)
        if (tenderedCentavos === null) throw new Error(t('pay.cashInvalid'))
        if (tenderedCentavos < totalCentavos) throw new Error(t('pay.cashTooLow'))
        payment = { method: 'cash', tenderedCentavos }
        paidCentavos = tenderedCentavos
      } else {
        if (!reference.trim()) throw new Error(t('pay.referenceRequired'))
        payment = { method: 'online', wallet, reference }
      }
      const result = await checkout(ctx, { requestId, lines: cart, payment })
      setReceipt({
        receiptNo: result.receiptNo,
        lines: cart.flatMap((item) => {
          const found = lookup(item)
          if (!found) return []
          return [
            {
              text: `${item.qty} × ${lineName(found.product, found.option)}`,
              totalCentavos: found.option.priceCentavos * item.qty,
            },
          ]
        }),
        totalCentavos,
        paidCentavos,
        changeCentavos: result.changeCentavos,
      })
      setCart([])
      setRequestId(null)
      setTendered('')
      setReference('')
    } catch (e) {
      if (e instanceof InsufficientStockError) {
        setError(
          t('pay.insufficient', {
            n: e.available,
            name: byId.get(e.productId)?.name ?? e.productId,
          }),
        )
      } else {
        setError(e instanceof Error ? e.message : String(e))
      }
    } finally {
      pendingRef.current = false
      setPending(false)
      setAskAge(false)
    }
  }

  function onPay() {
    if (pendingRef.current || cart.length === 0) return
    const needsAgeCheck = cart.some((item) => byId.get(item.productId)?.ageRestricted)
    if (needsAgeCheck && !askAge) return setAskAge(true)
    void pay()
  }

  if (receipt) {
    return (
      <section className="screen">
        <h2>{t('pay.receipt')}</h2>
        <p>{receipt.receiptNo}</p>
        <ul className="list">
          {receipt.lines.map((line, i) => (
            <li key={i}>
              <span className="grow">{line.text}</span>
              <span>{formatPeso(line.totalCentavos)}</span>
            </li>
          ))}
        </ul>
        <p>
          {t('sell.total')}: <strong>{formatPeso(receipt.totalCentavos)}</strong>
        </p>
        <p>
          {t('pay.paid')}: {formatPeso(receipt.paidCentavos)}
        </p>
        <p>
          {t('pay.change')}:{' '}
          <span data-testid="receipt-change">{formatPeso(receipt.changeCentavos)}</span>
        </p>
        <button type="button" className="primary" onClick={() => setReceipt(null)}>
          {t('pay.newSale')}
        </button>
      </section>
    )
  }

  const needle = search.trim().toLowerCase()
  const tiles = products.flatMap((product) =>
    product.sellOptions
      .map((option) => ({ product, option, name: lineName(product, option) }))
      .filter(
        ({ product: p, option: o }) =>
          needle === '' ||
          [p.name, p.brand ?? '', o.label, ...p.barcodes].some((text) =>
            text.toLowerCase().includes(needle),
          ),
      ),
  )

  return (
    <section className="screen sell-layout">
      <div>
        <input
          ref={searchInput}
          type="search"
          aria-label={t('sell.search')}
          placeholder={t('sell.search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {products.length === 0 && <p>{t('sell.noProducts')}</p>}
        <div className="tiles">
          {tiles.map(({ product, option, name }) => (
            <button
              type="button"
              className="tile"
              key={`${product.productId}-${option.id}`}
              aria-label={name}
              onClick={() => addItem(product.productId, option.id)}
            >
              <ProductPhoto ctx={ctx} product={product} />
              <span aria-hidden="true">{name}</span>
              <small aria-hidden="true">{formatPeso(option.priceCentavos)}</small>
            </button>
          ))}
        </div>
      </div>

      <div>
        <h2>{t('sell.cart')}</h2>
        {cart.length === 0 && <p>{t('sell.cartEmpty')}</p>}
        {cart.map((item) => {
          const found = lookup(item)
          if (!found) return null
          const name = lineName(found.product, found.option)
          return (
            <div className="cart-line" key={`${item.productId}-${item.optionId}`}>
              <span className="grow">{name}</span>
              <div className="qty-control">
                <button
                  type="button"
                  aria-label={t('sell.decrease', { name })}
                  onClick={() => changeQty(item.productId, item.optionId, -1)}
                >
                  −
                </button>
                <span data-testid={`qty-${item.productId}-${item.optionId}`}>{item.qty}</span>
                <button
                  type="button"
                  aria-label={t('sell.increase', { name })}
                  onClick={() => changeQty(item.productId, item.optionId, 1)}
                >
                  +
                </button>
              </div>
              <span style={{ fontWeight: 600 }}>{formatPeso(found.option.priceCentavos * item.qty)}</span>
            </div>
          )
        })}
        <p style={{ fontSize: '1.25rem' }}>
          {t('sell.total')}: <strong data-testid="cart-total">{formatPeso(totalCentavos)}</strong>
        </p>

        <h2>{t('pay.title')}</h2>
        <div className="payment-toggle">
          <button
            type="button"
            className={method === 'cash' ? 'primary' : ''}
            onClick={() => setMethod('cash')}
          >
            {t('pay.cash')}
          </button>
          <button
            type="button"
            className={method === 'online' ? 'primary' : ''}
            onClick={() => setMethod('online')}
          >
            {t('pay.online')}
          </button>
        </div>
        {method === 'cash' ? (
          <>
            <label>
              {t('pay.tendered')}
              <input
                inputMode="decimal"
                value={tendered}
                onChange={(e) => setTendered(e.target.value)}
              />
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
              {quickTender.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  style={{ flex: 1, minHeight: '40px' }}
                  onClick={() => setTendered(amt.toString())}
                >
                  {amt}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="form-grid">
            <label>
              {t('pay.wallet')}
              <select value={wallet} onChange={(e) => setWallet(e.target.value as Wallet)}>
                <option value="gcash">{t('wallet.gcash')}</option>
                <option value="maya">{t('wallet.maya')}</option>
                <option value="other">{t('wallet.other')}</option>
              </select>
            </label>
            <label>
              {t('pay.reference')}
              <input value={reference} onChange={(e) => setReference(e.target.value)} />
            </label>
          </div>
        )}

        {askAge && (
          <div className="dialog" role="dialog" aria-modal="true">
            <p>{t('pay.confirm18')}</p>
            <div>
              <button type="button" className="primary" onClick={() => void pay()}>
                {t('pay.confirm18Button')}
              </button>{' '}
              <button type="button" onClick={() => setAskAge(false)}>
                {t('pay.cancel')}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div role="alert" className="dialog" style={{ borderColor: '#c62828', marginBottom: '1rem' }}>
            <p className="error" style={{ margin: 0 }}>{error}</p>
          </div>
        )}
        <button
          type="button"
          className="primary pay-button"
          disabled={cart.length === 0 || pending}
          onClick={onPay}
        >
          {t('pay.button')}
        </button>
      </div>
    </section>
  )
}
