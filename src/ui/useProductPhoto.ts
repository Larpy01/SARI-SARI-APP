import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import type { Ctx } from '../commands'
import type { ProductRow } from '../db/schema'

/** An object URL for the product's photo, or null. The URL is released when it is no longer shown. */
export function useProductPhoto(ctx: Ctx, product: ProductRow): string | null {
  const photo = useLiveQuery(
    () => (product.photoId ? ctx.db.photos.get(product.photoId) : undefined),
    [ctx.db, product.photoId],
  )
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!photo || typeof URL.createObjectURL !== 'function') return
    const next = URL.createObjectURL(photo.blob)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(next)
    return () => {
      URL.revokeObjectURL(next)
      setUrl(null)
    }
  }, [photo])

  return url
}
