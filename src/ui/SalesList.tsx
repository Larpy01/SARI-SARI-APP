import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { getAllowSellAtZero, setAllowSellAtZero, voidSale, type Ctx } from '../commands'
import type { SaleRow } from '../db/schema'
import { formatPeso } from '../domain/money'
import { can } from '../domain/permissions'
import { today as currentDay } from '../domain/time'
import { t } from '../i18n/t'
import { summarize } from '../reports/summary'
import SaleDetails from './SaleDetails'

function paymentText(sale: SaleRow): string {
  const p = sale.payment
  if (p.method === 'cash') return t('pay.cash')
  return `${t(`wallet.${p.wallet}` as const)} ${p.reference}`
}

export default function SalesList({ ctx }: { ctx: Ctx }) {
  const sales = useLiveQuery(async () => {
    const today = currentDay()
    const rows = await ctx.db.sales.where('businessDay').equals(today).toArray()
    return rows.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
  }, [ctx.db])
  const allowZero = useLiveQuery(() => getAllowSellAtZero(ctx.db), [ctx.db])
  const [voidingId, setVoidingId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const today = currentDay()
  const totals = summarize(sales ?? [], [], today, today)
  const open = sales?.find((s) => s.id === openId)

  async function confirmVoid(saleId: string) {
    if (!reason.trim()) return setError(t('sales.reasonRequired'))
    try {
      await voidSale(ctx, saleId, reason)
      setVoidingId(null)
      setReason('')
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section className="screen">
      {can(ctx.user.role, 'settings.manage') && allowZero !== undefined && (
        <label>
          <input
            type="checkbox"
            checked={allowZero}
            onChange={(e) => void setAllowSellAtZero(ctx, e.target.checked)}
          />{' '}
          {t('settings.allowZero')}
        </label>
      )}
      <dl className="kpis">
        <div className="kpi main">
          <dt>{t('sales.total')}</dt>
          <dd data-testid="sales-total">{formatPeso(totals.totalCentavos)}</dd>
        </div>
        <div className="kpi">
          <dt>{t('sales.cashTotal')}</dt>
          <dd>{formatPeso(totals.byPayment.cash)}</dd>
        </div>
        <div className="kpi">
          <dt>{t('sales.onlineTotal')}</dt>
          <dd>{formatPeso(totals.totalCentavos - totals.byPayment.cash)}</dd>
        </div>
        <div className="kpi">
          <dt>{t('sales.count')}</dt>
          <dd>{totals.count}</dd>
        </div>
      </dl>
      <h2>{t('sales.title')}</h2>
      {sales?.length === 0 && <p>{t('sales.none')}</p>}
      <ul className="list">
        {sales?.map((sale) => (
          <li key={sale.id}>
            <button
              type="button"
              className="sale-open grow"
              onClick={() => setOpenId(sale.id)}
              aria-haspopup="dialog"
            >
              <span className={sale.voidedAt ? 'struck' : undefined}>
                <span id={`receipt-${sale.id}`}>{sale.receiptNo}</span>
                <small className="sub">
                  {new Date(sale.recordedAt).toLocaleTimeString('en-PH', { timeStyle: 'short' })}
                  {', '}
                  {paymentText(sale)}
                </small>
              </span>
              <strong className={sale.voidedAt ? 'struck' : undefined}>
                {formatPeso(sale.totalCentavos)}
              </strong>
              <span className="sale-more">{t('sales.details')}</span>
            </button>
            {sale.voidedAt && <span className="badge warn">{t('sales.voided')}</span>}
            {!sale.voidedAt && can(ctx.user.role, 'sale.void') && voidingId !== sale.id && (
              <button
                type="button"
                aria-describedby={`receipt-${sale.id}`}
                onClick={() => {
                  setVoidingId(sale.id)
                  setReason('')
                  setError('')
                }}
              >
                {t('sales.void')}
              </button>
            )}
            {voidingId === sale.id && (
              <div className="form-grid full">
                <label>
                  {t('sales.voidReason')}
                  <input value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                {error && (
                  <p role="alert" className="error">
                    {error}
                  </p>
                )}
                <div>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => void confirmVoid(sale.id)}
                  >
                    {t('sales.voidConfirm')}
                  </button>{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setVoidingId(null)
                      setError('')
                    }}
                  >
                    {t('pay.cancel')}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {open && <SaleDetails sale={open} onClose={() => setOpenId(null)} />}
    </section>
  )
}
