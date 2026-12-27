import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import type { Ctx } from '../commands'
import type { ProductRow } from '../db/schema'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'
import { CATEGORY_KEYS } from '../domain/categories'
import ProductForm from './ProductForm'

function ProductThumbnail({ ctx, product }: { ctx: Ctx; product: ProductRow }) {
  const photo = useLiveQuery(
    () => (product.photoId ? ctx.db.photos.get(product.photoId) : undefined),
    [ctx.db, product.photoId],
  )
  const [url, setUrl] = useState<string | null>(null)

  // Memoize URL creation to avoid flicker
  useLiveQuery(async () => {
    if (photo) {
      const newUrl = URL.createObjectURL(photo.blob)
      setUrl(newUrl)
      return () => URL.revokeObjectURL(newUrl)
    }
    setUrl(null)
  }, [photo])

  if (url) return <img src={url} alt="" style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '4px' }} />
  return <div style={{ width: '40px', height: '40px', background: '#eee', borderRadius: '4px', display: 'grid', placeItems: 'center' }}>{product.name.slice(0, 1).toUpperCase()}</div>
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

  const filteredProducts = products?.filter(p => !filter || p.category === filter)

  return (
    <section className="screen">
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        <button type="button" className="primary" onClick={() => setEditing('new')}>
          {t('product.add')}
        </button>
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">{t('category.all')}</option>
          {CATEGORY_KEYS.map((key) => (
            <option key={key} value={key}>{t(`category.${key}`)}</option>
          ))}
        </select>
      </div>

      {products?.length === 0 && <p>{t('product.none')}</p>}
      <ul className="list">
        {filteredProducts?.map((p) => (
          <li key={p.productId}>
            <ProductThumbnail ctx={ctx} product={p} />
            <span className="grow">
              <strong>{p.name}</strong>
              {p.brand && <small style={{ display: 'block', opacity: 0.7 }}>{p.brand}</small>}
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
