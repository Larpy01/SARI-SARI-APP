import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { Ctx } from '../commands'
import { countMoney, withdraw } from '../commands/money'
import { balanceOf, recentCounts } from '../db/money'
import type { CashWithdrawnPayload } from '../domain/events'
import { formatPeso, pesosToCentavos } from '../domain/money'
import { can } from '../domain/permissions'
import { businessDay, today } from '../domain/time'
import { t } from '../i18n/t'
import { storeTime } from '../reports/summary'
import CashInOut from './CashInOut'
import { useSave } from './cashShared'
import LoadPanel from './LoadPanel'

const REASONS = ['allowance', 'supplier', 'personal', 'other'] as const
type Reason = (typeof REASONS)[number]

function CountForm({ ctx }: { ctx: Ctx }) {
  const [counted, setCounted] = useState('')
  const [saved, setSaved] = useState(false)
  const { busy, error, fail, save } = useSave()

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    setSaved(false)
    const centavos = pesosToCentavos(counted)
    if (centavos === null) return fail(t('cash.badAmount'))
    if (await save(() => countMoney(ctx, 'drawer', centavos))) {
      setCounted('')
      setSaved(true)
    }
  }

  return (
    <form className="panel form-grid" onSubmit={(e) => void onSubmit(e)}>
      <h2>{t('cash.countTitle')}</h2>
      <label>
        {t('cash.counted')}
        <input
          inputMode="decimal"
          value={counted}
          onChange={(e) => {
            setSaved(false)
            setCounted(e.target.value)
          }}
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {saved && <p role="status">{t('cash.countSaved')}</p>}
      <button type="submit" className="primary" disabled={busy}>
        {t('cash.saveCount')}
      </button>
    </form>
  )
}

function WithdrawForm({ ctx, names }: { ctx: Ctx; names: string[] }) {
  const [who, setWho] = useState('')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState<Reason | ''>('')
  const [note, setNote] = useState('')
  const { busy, error, fail, save } = useSave()

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    const centavos = pesosToCentavos(amount)
    if (!who.trim() || !reason || !amount.trim()) return fail(t('cash.fillAll'))
    if (!centavos) return fail(t('cash.badAmount'))
    const input = {
      who: who.trim(),
      amountCentavos: centavos,
      reason,
      ...(note.trim() ? { note: note.trim() } : {}),
    }
    if (await save(() => withdraw(ctx, input))) {
      setWho('')
      setAmount('')
      setReason('')
      setNote('')
    }
  }

  return (
    <form className="panel form-grid" onSubmit={(e) => void onSubmit(e)}>
      <h2>{t('cash.withdrawTitle')}</h2>
      <label>
        {t('cash.who')}
        <input
          list="cash-names"
          maxLength={60}
          value={who}
          onChange={(e) => setWho(e.target.value)}
        />
      </label>
      <datalist id="cash-names">
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <label>
        {t('cash.amount')}
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label>
        {t('cash.reason')}
        <select value={reason} onChange={(e) => setReason(e.target.value as Reason | '')}>
          <option value="">{t('cash.choose')}</option>
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {t(`cash.reason.${r}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('cash.note')}
        <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {t('cash.withdraw')}
      </button>
    </form>
  )
}

function Drawer({ ctx }: { ctx: Ctx }) {
  // Only the owner sees what should be in the drawer, so a count is not steered by it.
  const owner = can(ctx.user.role, 'money.manage')
  const drawer = useLiveQuery(
    async () => ({
      now: await balanceOf(ctx.db, 'drawer'),
      counts: await recentCounts(ctx.db, 'drawer'),
    }),
    [ctx.db],
  )
  const withdrawals = useLiveQuery(async () => {
    const events = await ctx.db.events.toArray()
    return events
      .filter((e) => e.type === 'cash.withdrawn' && e.syncState !== 'rejected')
      .map((e) => ({ id: e.id, at: e.occurredAt, ...(e.payload as CashWithdrawnPayload) }))
      .sort((a, b) => b.at.localeCompare(a.at))
  }, [ctx.db])
  const todays = withdrawals?.filter((w) => businessDay(w.at) === today())
  const last = drawer?.counts[0]

  return (
    <>
      {owner && drawer && !last && <p>{t('cash.startCounting')}</p>}
      {owner && last && (
        <dl className="kpis">
          <div className="kpi main">
            <dt>{t('cash.expectedNow')}</dt>
            <dd data-testid="cash-expected-now">{formatPeso(drawer.now)}</dd>
          </div>
          <div className="kpi">
            <dt>{t('cash.lastCount')}</dt>
            <dd>{formatPeso(last.countedCentavos)}</dd>
          </div>
          {last.expectedCentavos !== null && (
            <>
              <div className="kpi">
                <dt>{t('cash.expectedAtCount')}</dt>
                <dd data-testid="cash-expected-at-count">{formatPeso(last.expectedCentavos)}</dd>
              </div>
              <div className="kpi">
                <dt>{t('cash.difference')}</dt>
                <dd data-testid="cash-difference">
                  {formatPeso(last.countedCentavos - last.expectedCentavos)}
                </dd>
              </div>
            </>
          )}
        </dl>
      )}
      {owner && drawer && drawer.counts.length > 1 && (
        <>
          <h2 id="recent-counts">{t('cash.recentCounts')}</h2>
          <ul className="list" aria-labelledby="recent-counts">
            {drawer.counts.map((c) => (
              <li key={c.id}>
                <span className="grow">
                  {new Date(c.at).toLocaleString('en-PH', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                  <small className="sub">
                    {t('cash.counted')}
                    {': '}
                    {formatPeso(c.countedCentavos)}
                  </small>
                </span>
                {c.expectedCentavos !== null && (
                  <strong>{formatPeso(c.countedCentavos - c.expectedCentavos)}</strong>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <CountForm ctx={ctx} />
      <WithdrawForm ctx={ctx} names={[...new Set(withdrawals?.map((w) => w.who))]} />
      <h2>{t('cash.todayTitle')}</h2>
      {todays?.length === 0 && <p>{t('cash.none')}</p>}
      <ul className="list">
        {todays?.map((w) => (
          <li key={w.id}>
            <span className="grow">
              {w.who}
              <small className="sub">
                {storeTime(w.at)}
                {', '}
                {t(`cash.reason.${w.reason}`)}
                {w.note ? `, ${w.note}` : ''}
              </small>
            </span>
            <strong>{formatPeso(w.amountCentavos)}</strong>
          </li>
        ))}
      </ul>
    </>
  )
}

const TABS = [
  { id: 'drawer', label: 'cash.tabDrawer' },
  { id: 'inout', label: 'cash.tabInOut' },
  { id: 'load', label: 'cash.tabLoad' },
] as const

export default function CashScreen({ ctx }: { ctx: Ctx }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('drawer')
  return (
    <section className="screen">
      <div className="segments" role="group" aria-label={t('cash.sections')}>
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={tab === id ? 'primary' : ''}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {tab === 'drawer' && <Drawer ctx={ctx} />}
      {tab === 'inout' && <CashInOut ctx={ctx} />}
      {tab === 'load' && <LoadPanel ctx={ctx} />}
    </section>
  )
}
