import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { Ctx } from '../commands'
import type { ProductRow } from '../db/schema'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'
import ProductForm from './ProductForm'

export default function ProductsScreen({ ctx }: { ctx: Ctx }) {
  const products = useLiveQuery(() => ctx.db.products.orderBy('name').toArray(), [ctx.db])
  const [editing, setEditing] = useState<ProductRow | 'new' | null>(null)

  if (editing) {
    return (
      <section className="screen">
        <ProductForm
          ctx={ctx}
          product={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(null)}
        />
      </section>
    )
  }

  return (
    <section className="screen">
      <button type="button" className="primary" onClick={() => setEditing('new')}>
        {t('product.add')}
      </button>
      {products?.length === 0 && <p>{t('product.none')}</p>}
      <ul className="list">
        {products?.map((p) => (
          <li key={p.productId}>
            <span className="grow">
              <span>{p.name}</span>
              {p.brand && <small> {p.brand}</small>}
            </span>
            <span>{formatPeso(p.sellOptions[0].priceCentavos)}</span>
            <button
              type="button"
              aria-label={`${t('product.edit')} ${p.name}`}
              onClick={() => setEditing(p)}
            >
              {t('product.edit')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
