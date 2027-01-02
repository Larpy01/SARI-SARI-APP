import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { Ctx } from '../commands'
import { countMoney, sellLoad, topUpLoad } from '../commands/money'
import { balanceOf } from '../db/money'
import type { LoadSalePayload, LoadTopupPayload } from '../domain/events'
import { formatPeso, pesosToCentavos } from '../domain/money'
import { can } from '../domain/permissions'
import { businessDay, today } from '../domain/time'
import { t } from '../i18n/t'
import { storeTime } from '../reports/summary'
import { useSave } from './cashShared'
import FormStatus from './FormStatus'

const NETWORKS = ['Globe', 'Smart', 'TM', 'TNT', 'DITO']
const SOURCES = ['outside', 'drawer', 'gcash', 'maya'] as const

function SellForm({ ctx, balance }: { ctx: Ctx; balance: number | null }) {
  const [network, setNetwork] = useState('')
  const [face, setFace] = useState('')
  const [price, setPrice] = useState('')
  const { busy, error, done, edited, fail, save } = useSave()
  const faceCentavos = pesosToCentavos(face)

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    const priceCentavos = pesosToCentavos(price)
    if (!network.trim() || !faceCentavos || priceCentavos === null) return fail(t('load.fillAll'))
    const input = { network: network.trim(), faceCentavos, priceCentavos }
    if (await save(() => sellLoad(ctx, input))) {
      setNetwork('')
      setFace('')
      setPrice('')
    }
  }

  return (
    <form className="panel form-grid" onSubmit={(e) => void onSubmit(e)} onChange={edited}>
      <h2>{t('load.sellTitle')}</h2>
      <label>
        {t('load.network')}
        <input
          list="load-networks"
          maxLength={40}
          value={network}
          onChange={(e) => setNetwork(e.target.value)}
        />
      </label>
      <datalist id="load-networks">
        {NETWORKS.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <label>
        {t('load.face')}
        <input inputMode="decimal" value={face} onChange={(e) => setFace(e.target.value)} />
      </label>
      <label>
        {t('load.price')}
        <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>
      {/* A warning only: the load wallet may have been topped up without being recorded yet. */}
      {balance !== null && (faceCentavos ?? 0) > balance && <p role="status">{t('load.low')}</p>}
      <FormStatus error={error} done={done && t('load.sold')} />
      <button type="submit" className="primary" disabled={busy}>
        {t('load.sell')}
      </button>
    </form>
  )
}

function TopUpForm({ ctx }: { ctx: Ctx }) {
  const [face, setFace] = useState('')
  const [paid, setPaid] = useState('')
  const [paidFrom, setPaidFrom] = useState<LoadTopupPayload['paidFrom']>('outside')
  const { busy, error, done, edited, fail, save } = useSave()

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    const faceCentavos = pesosToCentavos(face)
    const paidCentavos = pesosToCentavos(paid)
    if (!faceCentavos || paidCentavos === null) return fail(t('load.fillTopUp'))
    if (await save(() => topUpLoad(ctx, { faceCentavos, paidCentavos, paidFrom }))) {
      setFace('')
      setPaid('')
    }
  }

  return (
    <form className="panel form-grid" onSubmit={(e) => void onSubmit(e)} onChange={edited}>
      <h2>{t('load.topUpTitle')}</h2>
      <label>
        {t('load.topUpFace')}
        <input inputMode="decimal" value={face} onChange={(e) => setFace(e.target.value)} />
      </label>
      <label>
        {t('load.topUpPaid')}
        <input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value)} />
      </label>
      <label>
        {t('load.paidFrom')}
        <select
          value={paidFrom}
          onChange={(e) => setPaidFrom(e.target.value as LoadTopupPayload['paidFrom'])}
        >
          {SOURCES.map((source) => (
            <option key={source} value={source}>
              {t(`load.from.${source}`)}
            </option>
          ))}
        </select>
      </label>
      <FormStatus error={error} done={done && t('load.toppedUp')} />
      <button type="submit" disabled={busy}>
        {t('load.topUp')}
      </button>
    </form>
  )
}

function SetBalanceForm({ ctx }: { ctx: Ctx }) {
  const [amount, setAmount] = useState('')
  const { busy, error, done, edited, fail, save } = useSave()

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    const centavos = pesosToCentavos(amount)
    if (centavos === null) return fail(t('cash.badAmount'))
    if (await save(() => countMoney(ctx, 'load', centavos))) setAmount('')
  }

  return (
    <form className="panel form-grid" onSubmit={(e) => void onSubmit(e)} onChange={edited}>
      <h2>{t('load.setTitle')}</h2>
      <label>
        {t('load.setAmount')}
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <FormStatus error={error} done={done && t('cash.countSaved')} />
      <button type="submit" disabled={busy}>
        {t('load.set')}
      </button>
    </form>
  )
}

export default function LoadPanel({ ctx }: { ctx: Ctx }) {
  const owner = can(ctx.user.role, 'money.manage')
  const state = useLiveQuery(async () => {
    const events = await ctx.db.events.toArray()
    return {
      balance: (await ctx.db.counts.get('load')) ? await balanceOf(ctx.db, 'load') : null,
      sales: events
        .filter((e) => e.type === 'load.sale' && e.syncState !== 'rejected')
        .filter((e) => businessDay(e.occurredAt) === today())
        .map((e) => ({ id: e.id, at: e.occurredAt, ...(e.payload as LoadSalePayload) }))
        .sort((a, b) => b.at.localeCompare(a.at)),
    }
  }, [ctx.db])

  return (
    <>
      {owner && state && (
        <dl className="kpis">
          <div className="kpi main">
            <dt>{t('load.balance')}</dt>
            <dd data-testid="balance-load">
              {state.balance === null ? t('cash.notSet') : formatPeso(state.balance)}
            </dd>
          </div>
        </dl>
      )}
      <SellForm ctx={ctx} balance={state?.balance ?? null} />
      {owner && <TopUpForm ctx={ctx} />}
      {owner && <SetBalanceForm ctx={ctx} />}
      <h2>{t('load.today')}</h2>
      {state?.sales.length === 0 && <p>{t('load.none')}</p>}
      <ul className="list">
        {state?.sales.map((s) => (
          <li key={s.id}>
            <span className="grow">
              {s.network}
              <small className="sub">
                {storeTime(s.at)}
                {', '}
                {t('load.face')}
                {': '}
                {formatPeso(s.faceCentavos)}
              </small>
            </span>
            <strong>{formatPeso(s.priceCentavos)}</strong>
          </li>
        ))}
      </ul>
    </>
  )
}
