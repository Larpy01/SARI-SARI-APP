import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import {
  checkout,
  getAllowSellAtZero,
  InsufficientStockError,
  type Ctx,
  type PaymentInput,
} from '../commands'
import { availablePieces } from '../db/projections'
import type { ProductRow } from '../db/schema'
import type { SellOption } from '../domain/events'
import { newId } from '../domain/ids'
import { formatPeso, pesosToCentavos } from '../domain/money'
import { t } from '../i18n/t'
import { useCart, type CartItem, type CartState } from './useCart'
import { useProductPhoto } from './useProductPhoto'

interface Receipt {
  receiptNo: string
  lines: { text: string; totalCentavos: number }[]
  totalCentavos: number
  paidCentavos: number
  changeCentavos: number
}

type Wallet = 'gcash' | 'maya' | 'other'

function ProductPhoto({ ctx, product }: { ctx: Ctx; product: ProductRow }) {
  const url = useProductPhoto(ctx, product)
  if (url) return <img className="tile-photo" src={url} alt="" />
  return (
    <span className="tile-photo" aria-hidden="true">
      {product.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

const sameLine = (a: CartItem, productId: string, optionId: string) =>
  a.productId === productId && a.optionId === optionId

export default function SellScreen({ ctx, cartState }: { ctx: Ctx; cartState?: CartState }) {
  const products = useLiveQuery(
    async () => (await ctx.db.products.orderBy('name').toArray()).filter((p) => p.active),
    [ctx.db],
  )
  const stock = useLiveQuery(
    async () => new Map((await ctx.db.stock.toArray()).map((r) => [r.productId, r])),
    [ctx.db],
  )
  const allowZero = useLiveQuery(() => getAllowSellAtZero(ctx.db), [ctx.db])
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)

  // Focus the search box for keyboards and scanners, but do not pop up the phone keyboard.
  // It runs again once products have loaded, because the box does not exist before that.
  const ready = products !== undefined
  useEffect(() => {
    if (ready && !window.matchMedia?.('(pointer: coarse)').matches) searchInput.current?.focus()
  }, [ready])

  const ownCart = useCart()
  const { cart, setCart, requestId, setRequestId } = cartState ?? ownCart
  const ageDialog = useRef<HTMLDialogElement>(null)
  const cartHeading = useRef<HTMLHeadingElement>(null)
  const receiptHeading = useRef<HTMLHeadingElement>(null)
  const [method, setMethod] = useState<'cash' | 'online'>('cash')
  const [tendered, setTendered] = useState('')
  const [wallet, setWallet] = useState<Wallet>('gcash')
  const [reference, setReference] = useState('')
  const [askAge, setAskAge] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const [receipt, setReceipt] = useState<Receipt | null>(null)

  const quickTender = [20, 50, 100, 200, 500, 1000]

  /** Each tap adds that bill, the way cash is counted out. */
  const addCash = (pesos: number) =>
    setTendered((now) => String(((pesosToCentavos(now) ?? 0) + pesos * 100) / 100))

  // The native dialog keeps keyboard focus inside it and closes on Escape.
  useEffect(() => {
    const dialog = ageDialog.current
    if (!askAge || !dialog || dialog.open) return
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open', '')
  }, [askAge])

  useEffect(() => {
    if (receipt) receiptHeading.current?.focus()
  }, [receipt])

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

  /** A scanner types the code and presses Enter. */
  function addByBarcode() {
    const code = search.trim()
    if (!code) return
    const product = products?.find((p) => p.barcodes.includes(code))
    if (!product) {
      setNotice(/^\d{4,}$/.test(code) ? t('sell.barcodeUnknown', { code }) : '')
      return
    }
    const option = product.sellOptions[0]
    const units = Math.floor(availablePieces(stock?.get(product.productId)) / option.pieces)
    setSearch('')
    if (units === 0 && allowZero === false) {
      setNotice(`${product.name}: ${t('stock.soldOut')}`)
      return
    }
    addItem(product.productId, option.id)
    setNotice(t('sell.added', { name: lineName(product, option) }))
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

  const tenderedNow = tendered.trim() === '' ? null : pesosToCentavos(tendered)
  const difference =
    tenderedNow === null || cart.length === 0 ? null : tenderedNow - totalCentavos
  const itemCount = cart.reduce((sum, item) => sum + item.qty, 0)

  function onPay() {
    if (pendingRef.current || cart.length === 0) return
    // Only the confirm button in the dialog may continue an age-restricted sale.
    if (cart.some((item) => byId.get(item.productId)?.ageRestricted)) return setAskAge(true)
    void pay()
  }

  if (receipt) {
    return (
      <section className="screen">
        <h2 ref={receiptHeading} tabIndex={-1}>
          {t('pay.receipt')}
        </h2>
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
          onChange={(e) => {
            setSearch(e.target.value)
            setNotice('')
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            addByBarcode()
          }}
        />
        <p className="note">{t('sell.searchHint')}</p>
        <p className="success" role="status">
          {notice}
        </p>
        {products.length === 0 && <p>{t('sell.noProducts')}</p>}
        {products.length > 0 && tiles.length === 0 && <p role="status">{t('sell.noMatch')}</p>}
        <div className="tiles">
          {tiles.map(({ product, option, name }) => {
            const id = `${product.productId}-${option.id}`
            const pieces = availablePieces(stock?.get(product.productId))
            const units = Math.floor(pieces / option.pieces)
            const level = units === 0 ? 'out' : pieces <= product.reorderLevel ? 'low' : 'ok'
            return (
              <button
                type="button"
                className={`tile ${level}`}
                key={id}
                aria-label={name}
                aria-describedby={`price-${id} stock-${id}`}
                disabled={level === 'out' && allowZero === false}
                onClick={() => addItem(product.productId, option.id)}
              >
                <ProductPhoto ctx={ctx} product={product} />
                <span className="tile-name" aria-hidden="true">
                  {name}
                </span>
                <span className="price-tag" id={`price-${id}`}>
                  {formatPeso(option.priceCentavos)}
                </span>
                <span className="tile-stock" id={`stock-${id}`}>
                  {level === 'out'
                    ? t('stock.soldOut')
                    : level === 'low'
                      ? t('stock.lowLeft', { n: units })
                      : t('stock.left', { n: units })}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div>
        <h2 ref={cartHeading} tabIndex={-1}>
          {t('sell.cart')}
        </h2>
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
              <span className="amount">{formatPeso(found.option.priceCentavos * item.qty)}</span>
            </div>
          )
        })}
        <p className="total">
          {t('sell.total')}: <strong data-testid="cart-total">{formatPeso(totalCentavos)}</strong>
        </p>

        <h2>{t('pay.title')}</h2>
        <div className="payment-toggle" role="group" aria-label={t('pay.method')}>
          <button
            type="button"
            className={method === 'cash' ? 'primary' : ''}
            aria-pressed={method === 'cash'}
            onClick={() => setMethod('cash')}
          >
            {t('pay.cash')}
          </button>
          <button
            type="button"
            className={method === 'online' ? 'primary' : ''}
            aria-pressed={method === 'online'}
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
            <div className="quick-cash" role="group" aria-label={t('pay.addCash')}>
              {quickTender.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => addCash(amt)}
                >
                  ₱{amt}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="clear-cash"
              disabled={tendered === ''}
              onClick={() => setTendered('')}
            >
              {t('pay.clearCash')}
            </button>
            <p className="change-preview" role="status">
              {difference === null
                ? ''
                : difference >= 0
                  ? `${t('pay.change')}: ${formatPeso(difference)}`
                  : t('pay.short', { amount: formatPeso(-difference) })}
            </p>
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
          <dialog
            ref={ageDialog}
            className="confirm"
            aria-labelledby="age-question"
            onClose={() => setAskAge(false)}
          >
            <p id="age-question">{t('pay.confirm18')}</p>
            <div className="actions">
              <button type="button" onClick={() => setAskAge(false)}>
                {t('pay.cancel')}
              </button>
              <button type="button" className="primary" onClick={() => void pay()}>
                {t('pay.confirm18Button')}
              </button>
            </div>
          </dialog>
        )}

        {error && (
          <p role="alert" className="error error-box">
            {error}
          </p>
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

      {cart.length > 0 && (
        <button
          type="button"
          className="primary cart-jump"
          onClick={() => {
            cartHeading.current?.scrollIntoView?.()
            cartHeading.current?.focus({ preventScroll: true })
          }}
        >
          {t('sell.viewCart', { n: itemCount, total: formatPeso(totalCentavos) })}
        </button>
      )}
    </section>
  )
}
