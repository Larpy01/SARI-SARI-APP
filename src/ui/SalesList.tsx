import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import {
  countedSinceSale,
  getAllowSellAtZero,
  setAllowSellAtZero,
  voidSale,
  type Ctx,
} from '../commands'
import type { SaleRow } from '../db/schema'
import { formatPeso } from '../domain/money'
import { can } from '../domain/permissions'
import { today as currentDay } from '../domain/time'
import { t } from '../i18n/t'
import { addDays, summarize } from '../reports/summary'
import SaleDetails from './SaleDetails'
import VoidReturnDialog from './VoidReturnDialog'
import Skeleton from './Skeleton'

function paymentText(sale: SaleRow): string {
  const p = sale.payment
  if (p.method === 'cash') return t('pay.cash')
  return `${t(`wallet.${p.wallet}` as const)} ${p.reference}`
}

/** "Dec 27, 2026" for a YYYY-MM-DD business day. */
const dayText = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-PH', {
    timeZone: 'UTC',
    dateStyle: 'medium',
  })

export default function SalesList({ ctx }: { ctx: Ctx }) {
  // null means today, so a screen left open moves to the new day after midnight.
  const [pickedDay, setPickedDay] = useState<string | null>(null)
  const today = currentDay()
  const day = pickedDay ?? today
  const isToday = day === today
  const sales = useLiveQuery(async () => {
    const rows = await ctx.db.sales.where('businessDay').equals(day).toArray()
    return rows.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
  }, [ctx.db, day])
  const allowZero = useLiveQuery(() => getAllowSellAtZero(ctx.db), [ctx.db])
  const [voidingId, setVoidingId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [asking, setAsking] = useState<{ saleId: string; counted: boolean } | null>(null)
  const totals = summarize(sales ?? [], [], day, day)
  const open = sales?.find((s) => s.id === openId)

  function showDay(next: string) {
    // An empty or future date means today.
    setPickedDay(next && next < today ? next : null)
    setVoidingId(null)
    setAsking(null)
    setOpenId(null)
    setError('')
  }

  async function askReturned(sale: SaleRow) {
    if (!reason.trim()) return setError(t('sales.reasonRequired'))
    setError('')
    setAsking({ saleId: sale.id, counted: await countedSinceSale(ctx.db, sale) })
  }

  async function confirmVoid(saleId: string, returned: boolean) {
    setAsking(null)
    try {
      await voidSale(ctx, saleId, reason, returned)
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
      {can(ctx.user.role, 'sales.history') && (
        <div className="segments" role="group" aria-label={t('sales.day')}>
          {(
            [
              [today, 'report.today'],
              [addDays(today, -1), 'sales.yesterday'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={day === value}
              className={day === value ? 'primary' : ''}
              onClick={() => showDay(value)}
            >
              {t(label)}
            </button>
          ))}
          <input
            type="date"
            aria-label={t('sales.pickDay')}
            value={day}
            max={today}
            onChange={(e) => showDay(e.target.value)}
          />
        </div>
      )}
      <dl className="kpis">
        <div className="kpi main">
          <dt>{t(isToday ? 'sales.total' : 'sales.totalDay')}</dt>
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
      <h2>{isToday ? t('sales.title') : t('sales.titleDay', { date: dayText(day) })}</h2>
      {!sales && <Skeleton />}
      {sales?.length === 0 && <p>{t(isToday ? 'sales.none' : 'sales.noneDay')}</p>}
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
                  <button type="button" className="primary" onClick={() => void askReturned(sale)}>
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
      {asking && (
        <VoidReturnDialog
          counted={asking.counted}
          onAnswer={(returned) => void confirmVoid(asking.saleId, returned)}
          onCancel={() => setAsking(null)}
        />
      )}
      {open && <SaleDetails sale={open} onClose={() => setOpenId(null)} />}
    </section>
  )
}
