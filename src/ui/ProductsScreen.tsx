import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { Ctx } from '../commands'
import type { ProductRow } from '../db/schema'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'
import { CATEGORY_KEYS } from '../domain/categories'
import ProductForm from './ProductForm'
import { useProductPhoto } from './useProductPhoto'
import Skeleton from './Skeleton'

function ProductThumbnail({ ctx, product }: { ctx: Ctx; product: ProductRow }) {
  const url = useProductPhoto(ctx, product)
  if (url) return <img className="thumb" src={url} alt="" />
  return (
    <span className="thumb" aria-hidden="true">
      {product.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

export default function ProductsScreen({ ctx }: { ctx: Ctx }) {
  const products = useLiveQuery(() => ctx.db.products.orderBy('name').toArray(), [ctx.db])
  const [editing, setEditing] = useState<ProductRow | 'new' | null>(null)
  const [filter, setFilter] = useState('')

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

  const filteredProducts = products?.filter((p) => !filter || p.category === filter)

  return (
    <section className="screen">
      <div className="toolbar">
        <button type="button" className="primary" onClick={() => setEditing('new')}>
          {t('product.add')}
        </button>
        <select
          aria-label={t('category.filter')}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">{t('category.all')}</option>
          {CATEGORY_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`category.${key}`)}
            </option>
          ))}
        </select>
      </div>

      {products?.length === 0 && <p>{t('product.none')}</p>}
      {!!products?.length && filteredProducts?.length === 0 && (
        <p role="status">{t('product.noneInCategory')}</p>
      )}
      {!products && <Skeleton />}
      <ul className="list">
        {filteredProducts?.map((p) => (
          <li key={p.productId}>
            <ProductThumbnail ctx={ctx} product={p} />
            <span className="grow">
              <strong>{p.name}</strong>
              {p.brand && <small className="sub">{p.brand}</small>}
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
