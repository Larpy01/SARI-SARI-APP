import { useState } from 'react'
import type { Ctx } from '../commands'
import { formatPeso } from '../domain/money'
import { today as currentDay } from '../domain/time'
import { t } from '../i18n/t'
import { downloadReport } from '../reports/pdf'
import { addDays, summarize } from '../reports/summary'
import { useStoreData } from './useStoreData'

export default function ReportsScreen({ ctx }: { ctx: Ctx }) {
  const today = currentDay()
  const [from, setFrom] = useState(() => addDays(today, -6))
  const [to, setTo] = useState(today)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valid = from !== '' && to !== '' && from <= to
  const data = useStoreData(ctx, valid ? from : today, valid ? to : today)
  const summary = data && valid ? summarize(data.sales, data.products, from, to) : null

  async function download() {
    if (!data || !summary || busy) return
    setBusy(true)
    setError('')
    try {
      await downloadReport({ from, to, summary, ...data })
    } catch {
      setError(t('report.downloadFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="screen">
      <h2>{t('nav.reports')}</h2>
      <div className="segments" role="group" aria-label={t('report.period')}>
        {(
          [
            [1, 'report.today'],
            [7, 'report.week'],
            [30, 'report.month'],
          ] as const
        ).map(([days, label]) => (
          <button
            key={days}
            type="button"
            aria-pressed={to === today && from === addDays(today, 1 - days)}
            className={to === today && from === addDays(today, 1 - days) ? 'primary' : ''}
            onClick={() => {
              setFrom(addDays(today, 1 - days))
              setTo(today)
            }}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <div className="range">
        <label>
          {t('report.from')}
          <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          {t('report.to')}
          <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {!valid && (
        <p role="alert" className="error">
          {t('report.badRange')}
        </p>
      )}
      <p className="note">{t('report.deviceOnly')}</p>

      {summary && (
        <>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => void download()}
          >
            {t('report.download')}
          </button>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <dl className="facts">
            <dt>{t('report.sales')}</dt>
            <dd>
              <strong>{formatPeso(summary.totalCentavos)}</strong>
            </dd>
            <dt>{t('sales.count')}</dt>
            <dd>{summary.count}</dd>
            <dt>{t('report.average')}</dt>
            <dd>{formatPeso(summary.averageCentavos)}</dd>
            <dt>{t('report.items')}</dt>
            <dd>{summary.pieces}</dd>
            <dt>{t('report.profit')}</dt>
            <dd>{formatPeso(summary.profitCentavos)}</dd>
            <dt>{t('sales.cashTotal')}</dt>
            <dd>{formatPeso(summary.byPayment.cash)}</dd>
            <dt>{t('sales.onlineTotal')}</dt>
            <dd>{formatPeso(summary.totalCentavos - summary.byPayment.cash)}</dd>
            <dt>{t('report.voided')}</dt>
            <dd>{summary.voided.length}</dd>
          </dl>
          <p className="note">{t('report.profitNote', { n: summary.linesWithoutCost })}</p>

          <h3>{t('report.byDay')}</h3>
          <table className="data">
            <thead>
              <tr>
                <th scope="col">{t('report.day')}</th>
                <th scope="col" className="num">
                  {t('sales.count')}
                </th>
                <th scope="col" className="num">
                  {t('sales.amount')}
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.byDay
                .filter((d) => d.count)
                .map((d) => (
                  <tr key={d.key}>
                    <td>{d.key}</td>
                    <td className="num">{d.count}</td>
                    <td className="num">{formatPeso(d.totalCentavos)}</td>
                  </tr>
                ))}
            </tbody>
          </table>

          <h3>{t('report.byProduct')}</h3>
          <table className="data">
            <thead>
              <tr>
                <th scope="col">{t('report.product')}</th>
                <th scope="col" className="num">
                  {t('report.pieces')}
                </th>
                <th scope="col" className="num">
                  {t('sales.amount')}
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.byProduct.map((p) => (
                <tr key={p.productId}>
                  <td>{p.name}</td>
                  <td className="num">{p.pieces}</td>
                  <td className="num">{formatPeso(p.totalCentavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {summary.count === 0 && <p>{t('report.empty')}</p>}
        </>
      )}
    </section>
  )
}
