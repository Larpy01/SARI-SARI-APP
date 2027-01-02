import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { Ctx } from '../commands'
import { feeRows, loadDiscount, saveFees, saveLoadDiscount } from '../commands/money'
import type { FeeRow } from '../domain/fees'
import { pesosToCentavos } from '../domain/money'
import { t } from '../i18n/t'
import { useSave } from './cashShared'
import FormStatus from './FormStatus'

type Text = { upTo: string; fee: string }

const toText = (rows: FeeRow[]): Text[] =>
  rows.map((r) => ({ upTo: String(r.upToCentavos / 100), fee: String(r.feeCentavos / 100) }))

/** Null when a box is not an amount, or the limits do not go up row by row. */
function toRows(text: Text[]): FeeRow[] | null {
  const rows: FeeRow[] = []
  for (const { upTo, fee } of text) {
    const upToCentavos = pesosToCentavos(upTo)
    const feeCentavos = pesosToCentavos(fee)
    if (!upToCentavos || feeCentavos === null) return null
    if (upToCentavos <= (rows.at(-1)?.upToCentavos ?? 0)) return null
    rows.push({ upToCentavos, feeCentavos })
  }
  return rows.length ? rows : null
}

function Chart({ ctx, wallet, saved }: { ctx: Ctx; wallet: 'gcash' | 'maya'; saved: FeeRow[] }) {
  const [rows, setRows] = useState(() => toText(saved))
  const { busy, error, done, edited, fail, save } = useSave()
  const change = (index: number, part: Partial<Text>) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, ...part } : row)))

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    const next = toRows(rows)
    if (!next) return fail(t('fees.invalid'))
    await save(() => saveFees(ctx, wallet, next))
  }

  return (
    <form className="form-grid" onSubmit={(e) => void onSubmit(e)} onChange={edited}>
      {rows.map((row, i) => (
        <div className="fee-row" key={i}>
          <label>
            {t('fees.upTo', { n: i + 1 })}
            <input
              inputMode="decimal"
              value={row.upTo}
              onChange={(e) => change(i, { upTo: e.target.value })}
            />
          </label>
          <label>
            {t('fees.fee', { n: i + 1 })}
            <input
              inputMode="decimal"
              value={row.fee}
              onChange={(e) => change(i, { fee: e.target.value })}
            />
          </label>
        </div>
      ))}
      <div className="segments">
        <button
          type="button"
          disabled={rows.length >= 40}
          onClick={() => setRows([...rows, { upTo: '', fee: '' }])}
        >
          {t('fees.add')}
        </button>
        <button
          type="button"
          disabled={rows.length <= 1}
          onClick={() => setRows(rows.slice(0, -1))}
        >
          {t('fees.remove')}
        </button>
      </div>
      <FormStatus error={error} done={done && t('fees.saved')} />
      <button type="submit" className="primary" disabled={busy}>
        {t('fees.save')}
      </button>
    </form>
  )
}

function Discount({ ctx, saved }: { ctx: Ctx; saved: number }) {
  const [percent, setPercent] = useState(String(saved))
  const { busy, error, done, edited, fail, save } = useSave()

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    const value = Number(percent)
    if (!percent.trim() || !(value >= 0 && value <= 100)) return fail(t('load.badDiscount'))
    await save(() => saveLoadDiscount(ctx, value))
  }

  return (
    <form className="panel form-grid" onSubmit={(e) => void onSubmit(e)} onChange={edited}>
      <h2>{t('load.discountTitle')}</h2>
      <label>
        {t('load.discount')}
        <input inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} />
      </label>
      <FormStatus error={error} done={done && t('load.discountSaved')} />
      <button type="submit" disabled={busy}>
        {t('load.saveDiscount')}
      </button>
    </form>
  )
}

export default function MoneySettings({ ctx }: { ctx: Ctx }) {
  const [wallet, setWallet] = useState<'gcash' | 'maya'>('gcash')
  // Read once per wallet, so that a sync does not overwrite what is being typed.
  const chart = useLiveQuery(
    async () => ({ wallet, rows: await feeRows(ctx.db, wallet) }),
    [ctx.db, wallet],
  )
  const discount = useLiveQuery(() => loadDiscount(ctx.db), [ctx.db])

  return (
    <>
      <section className="panel">
        <h2>{t('fees.title')}</h2>
        <div className="segments" role="group" aria-label={t('cash.wallet')}>
          {(['gcash', 'maya'] as const).map((w) => (
            <button
              key={w}
              type="button"
              className={wallet === w ? 'primary' : ''}
              aria-pressed={wallet === w}
              onClick={() => setWallet(w)}
            >
              {t(`wallet.${w}`)}
            </button>
          ))}
        </div>
        {chart?.wallet === wallet && (
          <Chart key={wallet} ctx={ctx} wallet={wallet} saved={chart.rows} />
        )}
      </section>
      {discount !== undefined && <Discount ctx={ctx} saved={discount} />}
    </>
  )
}
