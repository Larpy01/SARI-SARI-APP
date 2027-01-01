import { useEffect, useRef, useState } from 'react'
import { saveProduct, type Ctx } from '../commands'
import type { ProductRow } from '../db/schema'
import { CATEGORY_KEYS, isCategoryKey } from '../domain/categories'
import { newId } from '../domain/ids'
import { pesosToCentavos } from '../domain/money'
import { can } from '../domain/permissions'
import { t } from '../i18n/t'
import { savePhoto, shrinkPhoto } from '../media/photo'

interface OptionDraft {
  id: string
  label: string
  pieces: string
  price: string
}

const pesoText = (centavos: number) => (centavos / 100).toFixed(2)

function draftsFrom(product?: ProductRow): OptionDraft[] {
  if (!product) return [{ id: newId(), label: 'Piece', pieces: '1', price: '' }]
  return product.sellOptions.map((o) => ({
    id: o.id,
    label: o.label,
    pieces: String(o.pieces),
    price: pesoText(o.priceCentavos),
  }))
}

export default function ProductForm({
  ctx,
  product,
  onDone,
}: {
  ctx: Ctx
  product?: ProductRow
  onDone: () => void
}) {
  // A cashier may add products and fix names, but not set prices of an existing product.
  const priceLocked = Boolean(product) && !can(ctx.user.role, 'product.price')
  const [name, setName] = useState(product?.name ?? '')
  const [brand, setBrand] = useState(product?.brand ?? '')
  const [category, setCategory] = useState(product?.category ?? '')
  const [barcodes, setBarcodes] = useState(product?.barcodes.join(', ') ?? '')
  const [cost, setCost] = useState(
    product?.costCentavos != null ? pesoText(product.costCentavos) : '',
  )
  const [reorder, setReorder] = useState(String(product?.reorderLevel ?? 0))
  const [ageRestricted, setAgeRestricted] = useState(product?.ageRestricted ?? false)
  const [photoId, setPhotoId] = useState<string | null>(product?.photoId ?? null)
  const [photoNote, setPhotoNote] = useState('')
  const [options, setOptions] = useState<OptionDraft[]>(() => draftsFrom(product))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const errorRef = useRef<HTMLParagraphElement>(null)

  // On a phone the form is long, so bring the message into view.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'center' })
  }, [error])

  const setOption = (index: number, change: Partial<OptionDraft>) =>
    setOptions((all) => all.map((o, i) => (i === index ? { ...o, ...change } : o)))

  async function onPhoto(file: File | undefined) {
    if (!file) return
    try {
      const { id, bytes } = await savePhoto(ctx.db, await shrinkPhoto(file))
      setPhotoId(id)
      setPhotoNote(t('product.photoSaved', { kb: Math.max(1, Math.round(bytes / 1024)) }))
    } catch {
      setPhotoNote(t('product.photoFailed'))
    }
  }

  async function onSave() {
    if (saving) return
    if (!name.trim()) return setError(t('product.nameRequired'))

    const sellOptions = []
    for (const [index, o] of options.entries()) {
      const n = index + 1
      if (!o.label.trim()) return setError(t('product.optionNeedsName', { n }))
      if (!/^\d+$/.test(o.pieces) || Number(o.pieces) < 1) {
        return setError(t('product.optionNeedsPieces', { n }))
      }
      const priceCentavos = pesosToCentavos(o.price)
      if (priceCentavos === null) return setError(t('product.optionNeedsPrice', { n }))
      sellOptions.push({ id: o.id, label: o.label.trim(), pieces: Number(o.pieces), priceCentavos })
    }
    const costCentavos = cost.trim() === '' ? null : pesosToCentavos(cost)
    if ((cost.trim() !== '' && costCentavos === null) || !/^\d+$/.test(reorder)) {
      return setError(t('product.fieldInvalid'))
    }

    setSaving(true)
    setError('')
    try {
      await saveProduct(ctx, {
        productId: product?.productId,
        name: name.trim(),
        brand: brand.trim() || undefined,
        category: category.trim() || undefined,
        barcodes: barcodes.split(/[,\s]+/).filter(Boolean),
        sellOptions,
        costCentavos,
        reorderLevel: Number(reorder),
        ageRestricted,
        active: product?.active ?? true,
        photoId,
      })
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSaving(false)
    }
  }

  return (
    <div className="form-grid">
      <label>
        {t('product.name')}
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        {t('product.brand')}
        <input value={brand} onChange={(e) => setBrand(e.target.value)} />
      </label>
      <label>
        {t('product.category')}
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{t('category.none')}</option>
          {/* A category typed in an older version stays selectable instead of disappearing. */}
          {category !== '' && !isCategoryKey(category) && (
            <option value={category}>{category}</option>
          )}
          {CATEGORY_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`category.${key}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('product.barcodes')}
        <input value={barcodes} onChange={(e) => setBarcodes(e.target.value)} />
      </label>

      <div className="option-row option-head" aria-hidden="true">
        <span>{t('product.optionLabel')}</span>
        <span>{t('product.optionPieces')}</span>
        <span>{t('product.optionPrice')}</span>
        <span />
      </div>
      {options.map((o, i) => (
        <div className="option-row" key={o.id}>
          <input
            aria-label={`${t('product.optionLabel')} ${i + 1}`}
            value={o.label}
            onChange={(e) => setOption(i, { label: e.target.value })}
          />
          <input
            aria-label={`${t('product.optionPieces')} ${i + 1}`}
            inputMode="numeric"
            value={o.pieces}
            disabled={priceLocked}
            onChange={(e) => setOption(i, { pieces: e.target.value })}
          />
          <input
            aria-label={`${t('product.optionPrice')} ${i + 1}`}
            inputMode="decimal"
            value={o.price}
            disabled={priceLocked}
            onChange={(e) => setOption(i, { price: e.target.value })}
          />
          {options.length > 1 ? (
            <button
              type="button"
              className="icon-button"
              aria-label={t('product.removeOption', { n: i + 1 })}
              disabled={priceLocked}
              onClick={() => setOptions((all) => all.filter((_, index) => index !== i))}
            >
              ×
            </button>
          ) : (
            <span />
          )}
        </div>
      ))}
      <button
        type="button"
        disabled={priceLocked}
        onClick={() =>
          setOptions((all) => [...all, { id: newId(), label: '', pieces: '1', price: '' }])
        }
      >
        {t('product.addOption')}
      </button>

      {can(ctx.user.role, 'cost.view') && (
        <label>
          {t('product.cost')}
          <input
            inputMode="decimal"
            value={cost}
            disabled={priceLocked}
            onChange={(e) => setCost(e.target.value)}
          />
        </label>
      )}
      <label>
        {t('product.reorder')}
        <input inputMode="numeric" value={reorder} onChange={(e) => setReorder(e.target.value)} />
      </label>
      <label>
        <span>
          <input
            type="checkbox"
            checked={ageRestricted}
            onChange={(e) => setAgeRestricted(e.target.checked)}
          />{' '}
          {t('product.ageRestricted')}
        </span>
      </label>
      <label>
        {t('product.photo')}
        <input
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => void onPhoto(e.target.files?.[0])}
        />
      </label>
      {photoNote && <p>{photoNote}</p>}

      {error && (
        <p role="alert" className="error" ref={errorRef}>
          {error}
        </p>
      )}
      <div>
        <button type="button" className="primary" disabled={saving} onClick={() => void onSave()}>
          {t('product.save')}
        </button>{' '}
        <button type="button" onClick={onDone}>
          {t('product.cancel')}
        </button>
      </div>
    </div>
  )
}
