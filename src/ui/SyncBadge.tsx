import { useLiveQuery } from 'dexie-react-hooks'
import { useSyncExternalStore } from 'react'
import type { StoreDb } from '../db/schema'
import { t } from '../i18n/t'
import { useSync } from '../sync/context'
import { needingAttention } from './attention'
import { lastSynced } from './syncText'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

export default function SyncBadge({ db, onOpen }: { db: StoreDb; onOpen?: () => void }) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine)
  const sync = useSync()
  const waiting = useLiveQuery(() => db.events.where('syncState').equals('pending').count(), [db])
  const attention = useLiveQuery(async () => (await needingAttention(db)).length, [db])
  return (
    <div className="sync-badge">
      <div className="sync-info">
        <span className={online ? 'badge' : 'badge warn'}>
          {online ? t('sync.online') : t('sync.offline')}
        </span>
        <span>{t('sync.waiting', { n: waiting ?? 0 })}</span>
        <span>{lastSynced(sync?.lastSyncAt)}</span>
        {(sync?.outcome?.status === 'signed_out' || sync?.outcome?.status === 'needs_fresh') && (
          <span className="badge warn">{t('sync.stopped')}</span>
        )}
      </div>
      {onOpen && (
        <button type="button" onClick={onOpen}>
          {attention ? (
            <span className="badge warn">{t('sync.attention', { n: attention })}</span>
          ) : (
            t('sync.title')
          )}
        </button>
      )}
    </div>
  )
}
