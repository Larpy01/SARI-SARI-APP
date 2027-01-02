import { useLiveQuery } from 'dexie-react-hooks'
import type { PushResult } from '../api/types'
import type { StoreDb } from '../db/schema'
import type { StoreEvent } from '../domain/events'
import { t } from '../i18n/t'
import { dismiss, needingAttention } from './attention'

type Reason = NonNullable<PushResult['reason']>

/** What the record was, in the shop's words. Never shows money. */
async function describe(db: StoreDb, e: StoreEvent): Promise<string> {
  const p = e.payload as {
    name?: string
    receiptNo?: string
    saleId?: string
    productId?: string
  }
  switch (e.type) {
    case 'sale.created':
      return t('attention.sale', { no: p.receiptNo ?? '' })
    case 'sale.voided': {
      const sale = await db.sales.get(p.saleId ?? '')
      return t('attention.void', { no: sale?.receiptNo ?? '' })
    }
    case 'product.saved':
      return t('attention.product', { name: p.name ?? '' })
    case 'settings.changed':
    case 'fees.changed':
    case 'load.settings':
      return t('attention.setting')
    case 'stock.received':
    case 'stock.adjusted':
    case 'stock.counted': {
      const product = await db.products.get(p.productId ?? '')
      return t('attention.stock', { name: product?.name ?? '' })
    }
    default:
      return t('attention.money')
  }
}

export default function NeedsAttention({ db }: { db: StoreDb }) {
  const items = useLiveQuery(
    async () =>
      Promise.all(
        (await needingAttention(db)).map(async (e) => ({
          id: e.id,
          what: await describe(db, e),
          when: new Date(e.occurredAt).toLocaleString('en-PH', {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
          reason: (e.rejectReason ?? 'invalid') as Reason,
        })),
      ),
    [db],
  )
  if (!items?.length) return null
  return (
    <div>
      <h3>{t('attention.title')}</h3>
      <ul className="list">
        {items.map((item) => (
          <li key={item.id}>
            <div className="grow attention-item">
              <strong>{item.what}</strong>
              <small>{item.when}</small>
              <span>{t(`attention.reason.${item.reason}`)}</span>
            </div>
            <button type="button" onClick={() => void dismiss(db, item.id)}>
              {t('attention.dismiss')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
