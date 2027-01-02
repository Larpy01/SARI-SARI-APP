import { useState, type ReactNode } from 'react'
import type { Ctx } from '../commands'
import { availablePieces } from '../db/projections'
import { formatPeso } from '../domain/money'
import { today as currentDay } from '../domain/time'
import { t, type LabelKey } from '../i18n/t'
import {
  addDays,
  percentChange,
  runningByHour,
  storeTime,
  storeTimeNow,
  summarize,
  type Summary,
} from '../reports/summary'
import { BarChart, LineChart, PieChart, type Slice } from './Charts'
import { useStoreData } from './useStoreData'

const periods = [
  { days: 1, label: 'report.today' },
  { days: 7, label: 'report.week' },
  { days: 30, label: 'report.month' },
] as const

function Change({ now, before }: { now: number; before: number }) {
  const percent = percentChange(now, before)
  if (percent === null) return <span className="change">{t('kpi.noEarlier')}</span>
  if (percent === 0) return <span className="change">{t('kpi.same')}</span>
  return percent > 0 ? (
    <span className="change up">▲ {t('kpi.up', { p: percent })}</span>
  ) : (
    <span className="change down">▼ {t('kpi.down', { p: -percent })}</span>
  )
}

/** A chart on the left and, on wide screens, its figures on the right. */
function Card({
  title,
  chart,
  children,
}: {
  title: string
  chart: ReactNode
  children: ReactNode
}) {
  return (
    <article className="card">
      <h3>{title}</h3>
      <div className="card-body">
        <div className="card-chart">{chart}</div>
        <dl className="card-values">{children}</dl>
      </div>
    </article>
  )
}

function Value({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value}
        {note}
      </dd>
    </div>
  )
}

function Comparison({
  now,
  before,
  beforeLabel,
}: {
  now: Summary
  before: Summary
  beforeLabel: LabelKey
}) {
  const rows = [
    { label: 'report.sales', a: now.totalCentavos, b: before.totalCentavos, show: formatPeso },
    { label: 'sales.count', a: now.count, b: before.count, show: String },
    {
      label: 'report.average',
      a: now.averageCentavos,
      b: before.averageCentavos,
      show: formatPeso,
    },
  ] as const
  return rows.map(({ label, a, b, show }) => (
    <Value
      key={label}
      label={t(label)}
      value={<strong>{show(a)}</strong>}
      note={
        <>
          <small>
            {t(beforeLabel)}: {show(b)}
          </small>
          <Change now={a} before={b} />
        </>
      }
    />
  ))
}

export default function OverviewScreen({ ctx }: { ctx: Ctx }) {
  const [days, setDays] = useState(7)
  const today = currentDay()
  // 60 days: the last 30 and the 30 before them.
  const data = useStoreData(ctx, addDays(today, -59), today)
  if (!data) return null

  const range = (from: string, to: string, sales = data.sales) =>
    summarize(sales, data.products, from, to)

  // Yesterday is cut off at the current time, so a morning is not compared with a whole day.
  const clock = storeTimeNow()
  const yesterday = addDays(today, -1)
  const day = range(today, today)
  const dayBefore = range(
    yesterday,
    yesterday,
    data.sales.filter((s) => storeTime(s.recordedAt) <= clock),
  )
  const wholeYesterday = range(yesterday, yesterday)
  const lastHour = Number(clock.slice(0, 2))
  const hoursWithSales = [...day.byHour, ...wholeYesterday.byHour].map((h) => Number(h.key))
  const firstHour = Math.min(6, lastHour, ...hoursWithSales)
  const endHour = Math.max(lastHour, ...hoursWithSales)
  const hourLabels = Array.from(
    { length: endHour - firstHour + 1 },
    (_, i) => `${String(firstHour + i).padStart(2, '0')}:00`,
  )
  const todayLine = runningByHour(day.byHour, firstHour, endHour).map((v, i) =>
    firstHour + i > lastHour ? null : v,
  )

  const week = range(addDays(today, -6), today)
  const weekBefore = range(addDays(today, -13), addDays(today, -7))
  const month = range(addDays(today, -29), today)
  const monthBefore = range(addDays(today, -59), addDays(today, -30))
  const dayNumber = (n: number) => `${t('report.day')} ${n + 1}`

  const summary = days === 1 ? day : days === 7 ? week : month
  const low = data.products.filter(
    (p) => p.active && availablePieces(data.stock.get(p.productId)) <= p.reorderLevel,
  )
  const payments: Slice[] = [
    { label: t('pay.cash'), centavos: summary.byPayment.cash },
    { label: t('wallet.gcash'), centavos: summary.byPayment.gcash },
    { label: t('wallet.maya'), centavos: summary.byPayment.maya },
    // Only once there is any, so the chart is not cluttered before utang is in use.
    ...(summary.byPayment.utang
      ? [{ label: t('pay.utang'), centavos: summary.byPayment.utang }]
      : []),
    { label: t('wallet.other'), centavos: summary.byPayment.other, rest: true },
  ]
  const shares: Slice[] = [
    ...summary.byProduct.slice(0, 3).map((p) => ({ label: p.name, centavos: p.totalCentavos })),
    {
      label: t('chart.others'),
      centavos: summary.byProduct.slice(3).reduce((sum, p) => sum + p.totalCentavos, 0),
      rest: true,
    },
  ]
  const best = summary.byProduct.slice(0, 5)

  return (
    <section className="screen overview">
      <h2>{t('nav.overview')}</h2>

      <Card
        title={t('kpi.day')}
        chart={
          <LineChart
            title={t('chart.running')}
            head={t('report.hour')}
            labels={hourLabels}
            series={[
              { name: t('report.today'), values: todayLine },
              {
                name: t('kpi.yesterday'),
                values: runningByHour(wholeYesterday.byHour, firstHour, endHour),
              },
            ]}
          />
        }
      >
        <Comparison now={day} before={dayBefore} beforeLabel="kpi.yesterdayByNow" />
      </Card>

      <Card
        title={t('report.week')}
        chart={
          <BarChart
            title={t('report.byDay')}
            head={t('report.day')}
            labels={week.byDay.map((d) => d.key.slice(5))}
            series={[
              { name: t('report.week'), values: week.byDay.map((d) => d.totalCentavos) },
              { name: t('kpi.weekBefore'), values: weekBefore.byDay.map((d) => d.totalCentavos) },
            ]}
          />
        }
      >
        <Comparison now={week} before={weekBefore} beforeLabel="kpi.weekBefore" />
      </Card>

      <Card
        title={t('report.month')}
        chart={
          <LineChart
            title={t('report.byDay')}
            head={t('report.day')}
            labels={month.byDay.map((_, i) => dayNumber(i))}
            series={[
              { name: t('report.month'), values: month.byDay.map((d) => d.totalCentavos) },
              { name: t('kpi.monthBefore'), values: monthBefore.byDay.map((d) => d.totalCentavos) },
            ]}
          />
        }
      >
        <Comparison now={month} before={monthBefore} beforeLabel="kpi.monthBefore" />
      </Card>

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

      {summary.count === 0 ? (
        <p>{t('report.empty')}</p>
      ) : (
        <>
          <Card
            title={t('report.topProducts')}
            chart={
              <BarChart
                title={t('report.topProducts')}
                head={t('report.product')}
                labels={best.map((p) => p.name)}
                series={[{ name: t('sales.amount'), values: best.map((p) => p.totalCentavos) }]}
              />
            }
          >
            <Value label={t('report.items')} value={<strong>{summary.pieces}</strong>} />
            <Value
              label={t('report.profit')}
              value={<strong>{formatPeso(summary.profitCentavos)}</strong>}
              note={<small>{t('report.profitNote', { n: summary.linesWithoutCost })}</small>}
            />
          </Card>
          <div className="pies">
            <article className="card">
              <PieChart title={t('chart.productShare')} slices={shares} />
            </article>
            <article className="card">
              <PieChart title={t('report.byPayment')} slices={payments} />
            </article>
          </div>
        </>
      )}

      {low.length > 0 && (
        <>
          <h3>
            {t('report.lowStock')} ({low.length})
          </h3>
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
      <p className="note">{t('report.deviceOnly')}</p>
    </section>
  )
}
