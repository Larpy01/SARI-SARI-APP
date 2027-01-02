import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { Ctx } from '../commands'
import { cashEntry, countMoney, feeRows } from '../commands/money'
import { balanceOf } from '../db/money'
import type { CashEntryPayload } from '../domain/events'
import { feeFor } from '../domain/fees'
import { formatPeso, pesosToCentavos } from '../domain/money'
import { can } from '../domain/permissions'
import { businessDay, today } from '../domain/time'
import { t } from '../i18n/t'
import { storeTime } from '../reports/summary'
import { useSave } from './cashShared'
import FormStatus from './FormStatus'

type Wallet = CashEntryPayload['wallet']

function EntryForm({ ctx }: { ctx: Ctx }) {
  const [direction, setDirection] = useState<'in' | 'out'>('in')
  const [wallet, setWallet] = useState<Wallet>('gcash')
  const [amount, setAmount] = useState('')
  const [typedFee, setTypedFee] = useState<string | null>(null)
  const [reference, setReference] = useState('')
  const { busy, error, done, edited, fail, save } = useSave()

  const loaded = useLiveQuery(async () => {
    // Other wallets are charged by the GCash chart, and the app does not track their balance.
    if (wallet === 'other') return { rows: await feeRows(ctx.db, 'gcash'), balance: null }
    return {
      rows: await feeRows(ctx.db, wallet),
      balance: (await ctx.db.counts.get(wallet)) ? await balanceOf(ctx.db, wallet) : null,
    }
  }, [ctx.db, wallet])

  const centavos = pesosToCentavos(amount)
  // The chart fills the fee in until someone types over it.
  const chartFee = centavos && loaded ? feeFor(loaded.rows, centavos) : null
  const fee = typedFee ?? (chartFee === null ? '' : String(chartFee / 100))
  const feeCentavos = pesosToCentavos(fee)
  const short = direction === 'in' && loaded?.balance != null && (centavos ?? 0) > loaded.balance

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!centavos || feeCentavos === null || !reference.trim()) return fail(t('cash.fillEntry'))
    const input = {
      direction,
      wallet,
      amountCentavos: centavos,
      feeCentavos,
      reference: reference.trim(),
    }
    if (await save(() => cashEntry(ctx, input))) {
      setAmount('')
      setTypedFee(null)
      setReference('')
    }
  }

  return (
    <form className="panel form-grid" onSubmit={(e) => void onSubmit(e)} onChange={edited}>
      <h2>{t('cash.tabInOut')}</h2>
      <div className="segments" role="group" aria-label={t('cash.direction')}>
        {(['in', 'out'] as const).map((d) => (
          <button
            key={d}
            type="button"
            className={direction === d ? 'primary' : ''}
            aria-pressed={direction === d}
            onClick={() => setDirection(d)}
          >
            {t(`cash.${d}`)}
          </button>
        ))}
      </div>
      <label>
        {t('cash.wallet')}
        <select
          value={wallet}
          onChange={(e) => {
            setWallet(e.target.value as Wallet)
            setTypedFee(null)
          }}
        >
          {(['gcash', 'maya', 'other'] as const).map((w) => (
            <option key={w} value={w}>
              {t(`wallet.${w}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('cash.amount')}
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value)
            setTypedFee(null)
          }}
        />
      </label>
      <label>
        {t('cash.fee')}
        <input inputMode="decimal" value={fee} onChange={(e) => setTypedFee(e.target.value)} />
      </label>
      <label>
        {t('cash.reference')}
        <input maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />
      </label>
      {centavos !== null && centavos > 0 && feeCentavos !== null && (
        <p data-testid="cash-hand-over">
          {direction === 'in'
            ? t('cash.collect', { total: formatPeso(centavos + feeCentavos) })
            : t('cash.give', { total: formatPeso(centavos), fee: formatPeso(feeCentavos) })}
        </p>
      )}
      {short && <p role="status">{t('cash.walletLow')}</p>}
      <FormStatus error={error} done={done && t('cash.entrySaved')} />
      <button type="submit" className="primary" disabled={busy}>
        {t('cash.saveEntry')}
      </button>
    </form>
  )
}

/** The owner's view of what is in each e-wallet, and where the starting amount is set. */
function Wallets({ ctx }: { ctx: Ctx }) {
  const [wallet, setWallet] = useState<'gcash' | 'maya'>('gcash')
  const [amount, setAmount] = useState('')
  const { busy, error, done, edited, fail, save } = useSave()
  const balances = useLiveQuery(
    () =>
      Promise.all(
        (['gcash', 'maya'] as const).map(async (id) => ({
          id,
          centavos: (await ctx.db.counts.get(id)) ? await balanceOf(ctx.db, id) : null,
        })),
      ),
    [ctx.db],
  )

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    const centavos = pesosToCentavos(amount)
    if (centavos === null) return fail(t('cash.badAmount'))
    if (await save(() => countMoney(ctx, wallet, centavos))) setAmount('')
  }

  return (
    <>
      <dl className="kpis">
        {balances?.map((b) => (
          <div className="kpi" key={b.id}>
            <dt>{t(`wallet.${b.id}`)}</dt>
            <dd data-testid={`balance-${b.id}`}>
              {b.centavos === null ? t('cash.notSet') : formatPeso(b.centavos)}
            </dd>
          </div>
        ))}
      </dl>
      <form className="panel form-grid" onSubmit={(e) => void onSubmit(e)} onChange={edited}>
        <h2>{t('cash.setWalletTitle')}</h2>
        <label>
          {t('cash.walletToSet')}
          <select value={wallet} onChange={(e) => setWallet(e.target.value as 'gcash' | 'maya')}>
            <option value="gcash">{t('wallet.gcash')}</option>
            <option value="maya">{t('wallet.maya')}</option>
          </select>
        </label>
        <label>
          {t('cash.walletAmount')}
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <FormStatus error={error} done={done && t('cash.countSaved')} />
        <button type="submit" disabled={busy}>
          {t('cash.setWallet')}
        </button>
      </form>
    </>
  )
}

export default function CashInOut({ ctx }: { ctx: Ctx }) {
  const entries = useLiveQuery(async () => {
    const events = await ctx.db.events.toArray()
    return events
      .filter((e) => e.type === 'cash.entry' && e.syncState !== 'rejected')
      .filter((e) => businessDay(e.occurredAt) === today())
      .map((e) => ({ id: e.id, at: e.occurredAt, ...(e.payload as CashEntryPayload) }))
      .sort((a, b) => b.at.localeCompare(a.at))
  }, [ctx.db])

  return (
    <>
      <EntryForm ctx={ctx} />
      {can(ctx.user.role, 'money.manage') && <Wallets ctx={ctx} />}
      <h2>{t('cash.entriesToday')}</h2>
      {entries?.length === 0 && <p>{t('cash.noEntries')}</p>}
      <ul className="list">
        {entries?.map((c) => (
          <li key={c.id}>
            <span className="grow">
              {t(`cash.${c.direction}`)}
              {', '}
              {t(`wallet.${c.wallet}`)}
              <small className="sub">
                {storeTime(c.at)}
                {', '}
                {t('cash.fee')}
                {': '}
                {formatPeso(c.feeCentavos)}
                {', '}
                {c.reference}
              </small>
            </span>
            <strong>{formatPeso(c.amountCentavos)}</strong>
          </li>
        ))}
      </ul>
    </>
  )
}
