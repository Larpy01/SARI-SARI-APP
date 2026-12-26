import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { guessDeviceName } from '../api/deviceName'
import { clearSession, loadSession, saveSession } from './store'

let db: StoreDb

beforeEach(() => {
  db = openStoreDb('test-' + newId())
})

afterEach(() => db.close())

const session = {
  token: 'tok',
  expiresAt: '2027-03-22T00:00:00Z',
  user: { id: 'u1', username: 'maria', displayName: 'Maria', role: 'owner' as const },
}

describe('session storage', () => {
  it('has no session at first', async () => {
    expect(await loadSession(db)).toBeNull()
  })

  it('saves and loads the same session', async () => {
    await saveSession(db, session)
    expect(await loadSession(db)).toEqual(session)
  })

  it('clears only the session, never the store data', async () => {
    await db.products.put({
      productId: 'p1',
      name: 'Coke',
      barcodes: [],
      sellOptions: [{ id: 'o', label: 'Piece', pieces: 1, priceCentavos: 100 }],
      costCentavos: null,
      reorderLevel: 0,
      ageRestricted: false,
      active: true,
      photoId: null,
      updatedAt: 'x',
    })
    await saveSession(db, session)
    await clearSession(db)
    expect(await loadSession(db)).toBeNull()
    expect(await db.products.count()).toBe(1)
  })
})

describe('guessDeviceName', () => {
  it('names an iPhone', () => {
    const ua =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'
    expect(guessDeviceName(ua, 5)).toBe('iPhone')
  })
  it('names an iPad, including one that says it is a Mac', () => {
    expect(guessDeviceName('Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X)', 5)).toBe('iPad')
    expect(
      guessDeviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5),
    ).toBe('iPad')
  })
  it('calls a desktop browser Browser, even a Mac without a touch screen', () => {
    expect(guessDeviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120', 0)).toBe(
      'Browser',
    )
    expect(guessDeviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('Browser')
  })
})
