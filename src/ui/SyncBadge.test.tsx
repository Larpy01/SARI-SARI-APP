import { render, screen } from '@testing-library/react'
import { appendEvent } from '../db/eventStore'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import SyncBadge from './SyncBadge'

let db: StoreDb

beforeEach(() => {
  db = openStoreDb('test-' + newId())
})

afterEach(() => {
  vi.restoreAllMocks()
  db.close()
})

const received = (pieces: number) => ({
  type: 'stock.received' as const,
  payload: { productId: 'p', pieces },
  userId: 'u1',
})

describe('SyncBadge', () => {
  it('shows how many events are waiting to sync', async () => {
    await appendEvent(db, received(1))
    await appendEvent(db, received(2))
    render(<SyncBadge db={db} />)
    expect(await screen.findByText(t('sync.waiting', { n: 2 }))).toBeInTheDocument()
    expect(screen.getByText(t('sync.lastNever'))).toBeInTheDocument()
  })

  it('shows Offline when the browser is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(<SyncBadge db={db} />)
    expect(await screen.findByText(t('sync.offline'))).toBeInTheDocument()
  })

  it('shows Online when the browser is online', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    render(<SyncBadge db={db} />)
    expect(await screen.findByText(t('sync.online'))).toBeInTheDocument()
  })
})
