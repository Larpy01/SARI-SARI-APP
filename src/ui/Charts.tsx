import { useState } from 'react'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'

export interface Point {
  label: string
  centavos: number
}

function DataTable({ head, points }: { head: string; points: Point[] }) {
  return (
    <details>
      <summary>{t('report.showTable')}</summary>
      <table className="data">
        <thead>
          <tr>
            <th scope="col">{head}</th>
            <th scope="col" className="num">
              {t('sales.amount')}
            </th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.label}>
              <td>{point.label}</td>
              <td className="num">{formatPeso(point.centavos)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

/** Columns over time. Tap or point at a column to read its value. */
export function ColumnChart({
  title,
  head,
  points,
}: {
  title: string
  head: string
  points: Point[]
}) {
  const [picked, setPicked] = useState<number | null>(null)
  const max = Math.max(1, ...points.map((p) => p.centavos))
  const best = points.reduce((top, p, i) => (p.centavos > points[top].centavos ? i : top), 0)
  const shown = points[picked ?? best]
  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
        {shown && (
          <p className="readout">
            {shown.label}: <strong>{formatPeso(shown.centavos)}</strong>
          </p>
        )}
      </figcaption>
      <div
        className="columns"
        role="img"
        aria-label={shown ? `${title}. ${shown.label}: ${formatPeso(shown.centavos)}` : title}
        onPointerLeave={() => setPicked(null)}
      >
        {points.map((point, i) => (
          <div
            key={point.label}
            className={i === (picked ?? best) ? 'column picked' : 'column'}
            onPointerEnter={() => setPicked(i)}
            onClick={() => setPicked(i)}
          >
            <span style={{ height: `${(point.centavos / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="axis" aria-hidden="true">
        <span>{points[0]?.label}</span>
        <span>{points.length > 1 ? points.at(-1)?.label : ''}</span>
      </div>
      <DataTable head={head} points={points} />
    </figure>
  )
}

/** Ranked horizontal bars, each with its name and value written out. */
export function BarList({ title, points }: { title: string; points: Point[] }) {
  const max = Math.max(1, ...points.map((p) => p.centavos))
  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
      </figcaption>
      <ul className="bars">
        {points.map((point) => (
          <li key={point.label}>
            <span className="bar-label">{point.label}</span>
            <strong>{formatPeso(point.centavos)}</strong>
            <span className="track" aria-hidden="true">
              <span style={{ width: `${(point.centavos / max) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </figure>
  )
}
