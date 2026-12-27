import { useState, type ReactNode } from 'react'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'

export interface Series {
  name: string
  /** Centavos for each label. null means "not there yet", so the line stops. */
  values: (number | null)[]
}

const peso = (value: number | null | undefined) => (value == null ? '' : formatPeso(value))

function DataTable({ head, labels, series }: { head: string; labels: string[]; series: Series[] }) {
  return (
    <details>
      <summary>{t('report.showTable')}</summary>
      <table className="data">
        <thead>
          <tr>
            <th scope="col">{head}</th>
            {series.map((s) => (
              <th scope="col" className="num" key={s.name}>
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, i) => (
            <tr key={label}>
              <td>{label}</td>
              {series.map((s) => (
                <td className="num" key={s.name}>
                  {peso(s.values[i])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

/** The legend, the value being pointed at, the drawing and its table. */
function Frame({
  title,
  head,
  labels,
  series,
  picked,
  everyLabel = false,
  children,
}: {
  title: string
  head: string
  labels: string[]
  series: Series[]
  picked: number
  /** Name each column, for a handful of categories. */
  everyLabel?: boolean
  children: ReactNode
}) {
  const reading = series.map((s) => `${s.name} ${peso(s.values[picked]) || '-'}`).join(', ')
  return (
    <figure className="chart">
      <figcaption>
        <h4>{title}</h4>
        {series.length > 1 && (
          <ul className="legend">
            {series.map((s, i) => (
              <li key={s.name}>
                <span className={`key series-${i + 1}`} aria-hidden="true" />
                {s.name}
              </li>
            ))}
          </ul>
        )}
        <p className="readout">
          {labels[picked]}: <strong>{reading}</strong>
        </p>
      </figcaption>
      <div role="img" aria-label={`${title}. ${labels[picked]}: ${reading}`}>
        {children}
      </div>
      <div className={everyLabel ? 'axis every' : 'axis'} aria-hidden="true">
        {everyLabel ? (
          labels.map((label) => <span key={label}>{label}</span>)
        ) : (
          <>
            <span>{labels[0]}</span>
            <span>{labels[Math.floor((labels.length - 1) / 2)]}</span>
            <span>{labels.at(-1)}</span>
          </>
        )}
      </div>
      <DataTable head={head} labels={labels} series={series} />
    </figure>
  )
}

const top = (series: Series[]) => Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0)))

/** The last position that has a value in the first series. */
const latest = (series: Series[]) =>
  Math.max(0, series[0].values.reduce<number>((last, v, i) => (v == null ? last : i), 0))

interface ChartProps {
  title: string
  head: string
  labels: string[]
  /** The first series is the current period, the second the one compared against. */
  series: Series[]
}

export function LineChart({ title, head, labels, series }: ChartProps) {
  const [hover, setHover] = useState<number | null>(null)
  const picked = Math.min(hover ?? latest(series), labels.length - 1)
  const max = top(series)
  const x = (i: number) => (labels.length === 1 ? 50 : (i / (labels.length - 1)) * 100)
  const y = (v: number) => 98 - (v / max) * 94
  return (
    <Frame title={title} head={head} labels={labels} series={series} picked={picked}>
      <div
        className="plot"
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const at = Math.round(((e.clientX - box.left) / box.width) * (labels.length - 1))
          setHover(Math.max(0, Math.min(labels.length - 1, at)))
        }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {[4, 51, 98].map((line) => (
            <line key={line} className="grid" x1="0" x2="100" y1={line} y2={line} />
          ))}
          <line className="cursor" x1={x(picked)} x2={x(picked)} y1="0" y2="100" />
          {series
            .map((s, n) => (
              <polyline
                key={s.name}
                className={`line series-${n + 1}`}
                points={s.values
                  .map((v, i) => (v == null ? '' : `${x(i)},${y(v)}`))
                  .filter(Boolean)
                  .join(' ')}
              />
            ))
            .reverse()}
        </svg>
        {series.map((s, n) => {
          const v = s.values[picked]
          return v == null ? null : (
            <span
              key={s.name}
              className={`dot series-${n + 1}`}
              style={{ left: `${x(picked)}%`, top: `${y(v)}%` }}
            />
          )
        })}
      </div>
    </Frame>
  )
}

/** Upright bars. With two series they stand side by side. */
export function BarChart({ title, head, labels, series }: ChartProps) {
  const [hover, setHover] = useState<number | null>(null)
  // A single series is a ranking, so start at the biggest. Two are days, so start at the latest.
  const start = series.length === 1 ? 0 : latest(series)
  const picked = Math.min(hover ?? start, labels.length - 1)
  const max = top(series)
  return (
    <Frame
      title={title}
      head={head}
      labels={labels}
      series={series}
      picked={picked}
      everyLabel={labels.length <= 7}
    >
      <div className="plot columns" onPointerLeave={() => setHover(null)}>
        {labels.map((label, i) => (
          <div
            key={label}
            className={i === picked ? 'column picked' : 'column'}
            onPointerEnter={() => setHover(i)}
            onClick={() => setHover(i)}
          >
            {series.map((s, n) => (
              <span
                key={s.name}
                className={`series-${n + 1}`}
                style={{ height: `${((s.values[i] ?? 0) / max) * 100}%` }}
              />
            ))}
          </div>
        ))}
      </div>
    </Frame>
  )
}

export interface Slice {
  label: string
  centavos: number
  /** True for the grouped remainder, which is drawn in neutral gray. */
  rest?: boolean
}

/** Shares of a total. Every slice is named, with its amount and percent beside the pie. */
export function PieChart({ title, slices }: { title: string; slices: Slice[] }) {
  const shown = slices.filter((s) => s.centavos > 0)
  const total = shown.reduce((sum, s) => sum + s.centavos, 0)
  const point = (share: number) => {
    const angle = share * 2 * Math.PI - Math.PI / 2
    return `${50 + 48 * Math.cos(angle)} ${50 + 48 * Math.sin(angle)}`
  }
  const tone = (slice: Slice, i: number) => (slice.rest ? 'rest' : `series-${(i % 3) + 1}`)
  return (
    <figure className="chart">
      <figcaption>
        <h4>{title}</h4>
      </figcaption>
      <div className="pie">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {shown.map((slice, i) => {
            const before = shown.slice(0, i).reduce((sum, s) => sum + s.centavos, 0) / total
            const share = slice.centavos / total
            return share === 1 ? (
              <circle key={slice.label} className={tone(slice, i)} cx="50" cy="50" r="48" />
            ) : (
              <path
                key={slice.label}
                className={tone(slice, i)}
                d={`M50 50 L${point(before)} A48 48 0 ${share > 0.5 ? 1 : 0} 1 ${point(before + share)} Z`}
              />
            )
          })}
        </svg>
        <ul className="pie-legend">
          {shown.map((slice, i) => (
            <li key={slice.label}>
              <span className={`key ${tone(slice, i)}`} aria-hidden="true" />
              <span className="grow">{slice.label}</span>
              <span className="num">
                <strong>{formatPeso(slice.centavos)}</strong>
                <small>{Math.round((slice.centavos / total) * 100)}%</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  )
}
