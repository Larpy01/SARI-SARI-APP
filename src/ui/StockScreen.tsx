import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { adjustStock, receiveStock, type Ctx } from '../commands'
import { availablePieces, isMismatch } from '../db/projections'
import { can } from '../domain/permissions'
import { t } from '../i18n/t'
import Skeleton from './Skeleton'

const wholeNumber = /^\d+$/

export default function StockScreen({ ctx }: { ctx: Ctx }) {
  const data = useLiveQuery(
    async () => ({
      products: (await ctx.db.products.orderBy('name').toArray()).filter((p) => p.active),
      stock: new Map((await ctx.db.stock.toArray()).map((r) => [r.productId, r])),
    }),
    [ctx.db],
  )
  const [receiveId, setReceiveId] = useState('')
  const [optionId, setOptionId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [countId, setCountId] = useState('')
  const [counted, setCounted] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)

  if (!data) {
    return (
      <section className="screen">
        <Skeleton />
      </section>
    )
  }
  const { products, stock } = data
  if (products.length === 0) {
    return (
      <section className="screen">
        <p>{t('stock.none')}</p>
      </section>
    )
  }

  const receiveProduct = products.find((p) => p.productId === receiveId) ?? products[0]
  const option =
    receiveProduct.sellOptions.find((o) => o.id === optionId) ?? receiveProduct.sellOptions[0]
  const countProduct = products.find((p) => p.productId === countId) ?? products[0]

  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    setDone('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const onReceive = () =>
    run(async () => {
      if (!wholeNumber.test(quantity) || Number(quantity) < 1)
        throw new Error(t('stock.invalidNumber'))
      await receiveStock(ctx, receiveProduct.productId, Number(quantity) * option.pieces)
      setQuantity('')
      setDone(
        t('stock.receivedDone', {
          name: receiveProduct.name,
          n: Number(quantity) * option.pieces,
        }),
      )
    })

  const onCount = () =>
    run(async () => {
      if (!wholeNumber.test(counted)) throw new Error(t('stock.invalidNumber'))
      await adjustStock(ctx, countProduct.productId, Number(counted), 'count')
      setCounted('')
      setDone(t('stock.countedDone', { name: countProduct.name, n: Number(counted) }))
    })

  return (
    <section className="screen">
      <ul className="list">
        {products.map((p) => {
          const row = stock.get(p.productId)
          const available = availablePieces(row)
          return (
            <li key={p.productId}>
              <span className="grow">{p.name}</span>
              <span>{t('stock.available', { n: available })}</span>
              {available <= p.reorderLevel && <span className="badge warn">{t('stock.low')}</span>}
              {row && isMismatch(row) && <span className="badge warn">{t('stock.mismatch')}</span>}
              {row && isMismatch(row) && (
                <small className="hint">
                  {can(ctx.user.role, 'stock.adjust')
                    ? t('stock.mismatchOwner')
                    : t('stock.mismatchCashier')}
                </small>
              )}
            </li>
          )
        })}
      </ul>

      <div className="form-grid">
        <h2>{t('stock.receiveTitle')}</h2>
        <label>
          {t('stock.receiveProduct')}
          <select
            value={receiveProduct.productId}
            onChange={(e) => {
              setReceiveId(e.target.value)
              setOptionId('')
            }}
          >
            {products.map((p) => (
              <option key={p.productId} value={p.productId}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('stock.receiveOption')}
          <select value={option.id} onChange={(e) => setOptionId(e.target.value)}>
            {receiveProduct.sellOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('stock.receiveQty')}
          <input
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </label>
        <button type="button" className="primary" disabled={busy} onClick={() => void onReceive()}>
          {t('stock.receiveButton')}
        </button>
      </div>

      {can(ctx.user.role, 'stock.adjust') && (
        <div className="form-grid">
          <h2>{t('stock.countTitle')}</h2>
          <label>
            {t('stock.countProduct')}
            <select value={countProduct.productId} onChange={(e) => setCountId(e.target.value)}>
              {products.map((p) => (
                <option key={p.productId} value={p.productId}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('stock.countedPieces')}
            <input
              inputMode="numeric"
              value={counted}
              onChange={(e) => setCounted(e.target.value)}
            />
          </label>
          <button type="button" className="primary" disabled={busy} onClick={() => void onCount()}>
            {t('stock.countButton')}
          </button>
        </div>
      )}

      <p role="status" className="success">
        {done}
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </section>
  )
}
