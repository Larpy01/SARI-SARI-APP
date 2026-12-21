import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { getAllowSellAtZero, setAllowSellAtZero, voidSale, type Ctx } from '../commands'
import type { SaleRow } from '../db/schema'
import { formatPeso } from '../domain/money'
import { can } from '../domain/permissions'
import { businessDay } from '../domain/time'
import { t } from '../i18n/t'

function paymentText(sale: SaleRow): string {
  const p = sale.payment
  if (p.method === 'cash') return t('pay.cash')
  return `${t(`wallet.${p.wallet}` as const)} ${p.reference}`
}

export default function SalesList({ ctx }: { ctx: Ctx }) {
  const sales = useLiveQuery(async () => {
    const today = businessDay(new Date().toISOString())
    const rows = await ctx.db.sales.where('businessDay').equals(today).toArray()
    return rows.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
  }, [ctx.db])
  const allowZero = useLiveQuery(() => getAllowSellAtZero(ctx.db), [ctx.db])
  const [voidingId, setVoidingId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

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
      <h2>{t('sales.title')}</h2>
      {sales?.length === 0 && <p>{t('sales.none')}</p>}
      <ul className="list">
        {sales?.map((sale) => (
          <li key={sale.id} style={{ flexWrap: 'wrap' }}>
            <span className={sale.voidedAt ? 'grow struck' : 'grow'}>{sale.receiptNo}</span>
            <span className={sale.voidedAt ? 'struck' : undefined}>
              {formatPeso(sale.totalCentavos)}
            </span>
            <small>{paymentText(sale)}</small>
            {sale.voidedAt && <span className="badge warn">{t('sales.voided')}</span>}
            {!sale.voidedAt && can(ctx.user.role, 'sale.void') && voidingId !== sale.id && (
              <button type="button" onClick={() => setVoidingId(sale.id)}>
                {t('sales.void')}
              </button>
            )}
            {voidingId === sale.id && (
              <div className="form-grid" style={{ width: '100%' }}>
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
    </section>
  )
}
