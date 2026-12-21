import { newId } from '../domain/ids'
import { openStoreDb } from '../db/schema'
import { fitWithin, savePhoto } from './photo'

describe('fitWithin', () => {
  it('shrinks a landscape photo to 640 on the longest side', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 640, height: 480 })
  })
  it('shrinks a portrait photo to 640 on the longest side', () => {
    expect(fitWithin(3024, 4032)).toEqual({ width: 480, height: 640 })
  })
  it('never enlarges a small photo', () => {
    expect(fitWithin(500, 400)).toEqual({ width: 500, height: 400 })
  })
})

describe('savePhoto', () => {
  it('stores the photo and returns its id and size', async () => {
    const db = openStoreDb('test-' + newId())
    const blob = new Blob(['hello photo'], { type: 'image/jpeg' })
    const saved = await savePhoto(db, blob)
    expect(saved.bytes).toBe(blob.size)
    const row = await db.photos.get(saved.id)
    expect(row?.bytes).toBe(blob.size)
    expect(row?.blob).toBeDefined()
    db.close()
  })
})
