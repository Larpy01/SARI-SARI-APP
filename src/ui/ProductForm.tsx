import { useState } from 'react'
import { saveProduct, type Ctx } from '../commands'
import type { ProductRow } from '../db/schema'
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
    for (const o of options) {
      const priceCentavos = pesosToCentavos(o.price)
      if (
        !o.label.trim() ||
        !/^\d+$/.test(o.pieces) ||
        Number(o.pieces) < 1 ||
        priceCentavos === null
      ) {
        return setError(t('product.optionInvalid'))
      }
      sellOptions.push({
        id: o.id,
        label: o.label.trim(),
        pieces: Number(o.pieces),
        priceCentavos,
      })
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
        <input value={category} onChange={(e) => setCategory(e.target.value)} />
      </label>
      <label>
        {t('product.barcodes')}
        <input value={barcodes} onChange={(e) => setBarcodes(e.target.value)} />
      </label>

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
            onChange={(e) => setOption(i, { pieces: e.target.value })}
          />
          <input
            aria-label={`${t('product.optionPrice')} ${i + 1}`}
            inputMode="decimal"
            value={o.price}
            disabled={priceLocked}
            onChange={(e) => setOption(i, { price: e.target.value })}
          />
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

      <label>
        {t('product.cost')}
        <input
          inputMode="decimal"
          value={cost}
          disabled={priceLocked}
          onChange={(e) => setCost(e.target.value)}
        />
      </label>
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
        <p role="alert" className="error">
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
