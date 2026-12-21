import type { StoreDb } from '../db/schema'
import { newId } from '../domain/ids'

const LONGEST_SIDE = 640
const JPEG_QUALITY = 0.7

/** Scales a size down so its longest side is at most `longestSide`. Never enlarges. */
export function fitWithin(
  width: number,
  height: number,
  longestSide = LONGEST_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= longestSide) return { width, height }
  const scale = longestSide / longest
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** Shrinks a camera photo to a small JPEG. Needs a real browser canvas, so it is checked on a device (Task 14). */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode() // browsers apply the photo's rotation when drawing an <img>
    const { width, height } = fitWithin(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is not available')
    context.drawImage(image, 0, 0, width, height)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('Could not shrink the photo'))),
        'image/jpeg',
        JPEG_QUALITY,
      ),
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function savePhoto(db: StoreDb, blob: Blob): Promise<{ id: string; bytes: number }> {
  const id = newId()
  await db.photos.put({ id, blob, bytes: blob.size, createdAt: new Date().toISOString() })
  return { id, bytes: blob.size }
}
