import { useState } from 'react'
import type { Ctx } from '../commands'
import { availablePieces } from '../db/projections'
import { formatPeso } from '../domain/money'
import { today as currentDay } from '../domain/time'
import { t } from '../i18n/t'
import { addDays, summarize } from '../reports/summary'
import { BarList, ColumnChart } from './Charts'
import { useStoreData } from './useStoreData'

const periods = [
  { days: 1, label: 'report.today' },
  { days: 7, label: 'report.week' },
  { days: 30, label: 'report.month' },
] as const

export default function OverviewScreen({ ctx }: { ctx: Ctx }) {
  const [days, setDays] = useState(7)
  const today = currentDay()
  const from = addDays(today, 1 - days)
  const data = useStoreData(ctx, from, today)
  if (!data) return null

  const summary = summarize(data.sales, data.products, from, today)
  const low = data.products.filter(
    (p) => p.active && availablePieces(data.stock.get(p.productId)) <= p.reorderLevel,
  )
  const payments = (['cash', 'gcash', 'maya', 'other'] as const)
    .map((key) => ({
      label: key === 'cash' ? t('pay.cash') : t(`wallet.${key}`),
      centavos: summary.byPayment[key],
    }))
    .filter((p) => p.centavos > 0)

  return (
    <section className="screen">
      <h2>{t('nav.overview')}</h2>
      <div className="segments" role="group" aria-label={t('report.period')}>
        {periods.map((period) => (
          <button
            key={period.days}
            type="button"
            className={days === period.days ? 'primary' : ''}
            aria-pressed={days === period.days}
            onClick={() => setDays(period.days)}
          >
            {t(period.label)}
          </button>
        ))}
      </div>
      <dl className="kpis">
        <div className="kpi main">
          <dt>{t('report.sales')}</dt>
          <dd>{formatPeso(summary.totalCentavos)}</dd>
        </div>
        <div className="kpi">
          <dt>{t('sales.count')}</dt>
          <dd>{summary.count}</dd>
        </div>
        <div className="kpi">
          <dt>{t('report.average')}</dt>
          <dd>{formatPeso(summary.averageCentavos)}</dd>
        </div>
        <div className="kpi">
          <dt>{t('report.items')}</dt>
          <dd>{summary.pieces}</dd>
        </div>
        <div className="kpi">
          <dt>{t('report.profit')}</dt>
          <dd>{formatPeso(summary.profitCentavos)}</dd>
        </div>
        <div className="kpi">
          <dt>{t('report.lowStock')}</dt>
          <dd>{low.length}</dd>
        </div>
      </dl>
      <p className="note">{t('report.profitNote', { n: summary.linesWithoutCost })}</p>
      <p className="note">{t('report.deviceOnly')}</p>

      {summary.count === 0 ? (
        <p>{t('report.empty')}</p>
      ) : (
        <>
          <ColumnChart
            key={days}
            title={days === 1 ? t('report.byHour') : t('report.byDay')}
            head={days === 1 ? t('report.hour') : t('report.day')}
            points={
              days === 1
                ? summary.byHour.map((h) => ({ label: `${h.key}:00`, centavos: h.totalCentavos }))
                : summary.byDay.map((d) => ({ label: d.key.slice(5), centavos: d.totalCentavos }))
            }
          />
          <BarList
            title={t('report.topProducts')}
            points={summary.byProduct
              .slice(0, 5)
              .map((p) => ({ label: p.name, centavos: p.totalCentavos }))}
          />
          <BarList title={t('report.byPayment')} points={payments} />
        </>
      )}

      {low.length > 0 && (
        <>
          <h3>{t('report.lowStock')}</h3>
          <ul className="list">
            {low.map((p) => (
              <li key={p.productId}>
                <span className="grow">{p.name}</span>
                <span className="badge warn">
                  {availablePieces(data.stock.get(p.productId)) === 0
                    ? t('stock.soldOut')
                    : t('stock.lowLeft', { n: availablePieces(data.stock.get(p.productId)) })}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
