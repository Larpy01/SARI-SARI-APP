import { t } from '../i18n/t'
import { openStoreDbSafely, requestPersistence } from './safeOpen'
import { openStoreDb } from './schema'

describe('openStoreDbSafely', () => {
  it('returns the database when it opens', async () => {
    const result = await openStoreDbSafely(() => openStoreDb('test-ok'))
    expect(result.ok).toBe(true)
    if (result.ok) result.db.close()
  })

  it('returns a readable message when the database cannot open', async () => {
    const result = await openStoreDbSafely(() => {
      throw new Error('IndexedDB is blocked')
    })
    expect(result).toEqual({ ok: false, message: t('storage.cannotOpen') })
  })

  it('returns a readable message when opening fails later', async () => {
    const db = openStoreDb('test-fail')
    db.open = () => Promise.reject(new Error('quota')) as never
    const result = await openStoreDbSafely(() => db)
    expect(result.ok).toBe(false)
  })
})

describe('requestPersistence', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is false when the browser has no storage manager', async () => {
    expect(await requestPersistence()).toBe(false)
  })

  it('passes through what the browser answers', async () => {
    vi.stubGlobal('navigator', { storage: { persist: async () => true } })
    expect(await requestPersistence()).toBe(true)
    vi.stubGlobal('navigator', { storage: { persist: async () => false } })
    expect(await requestPersistence()).toBe(false)
  })
})
