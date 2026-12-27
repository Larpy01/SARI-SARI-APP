import { useLiveQuery } from 'dexie-react-hooks'
import { useSyncExternalStore } from 'react'
import type { StoreDb } from '../db/schema'
import { t } from '../i18n/t'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/** Plan 1 only counts what is waiting. Plan 2 adds real syncing and the last synced time. */
export default function SyncBadge({ db }: { db: StoreDb }) {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine)
  const waiting = useLiveQuery(() => db.events.where('syncState').equals('pending').count(), [db])
  return (
    <div className="sync-badge" title={t('sync.lastNever')}>
      <span className={online ? 'badge' : 'badge warn'}>
        {online ? t('sync.online') : t('sync.offline')}
      </span>
      <span>{t('sync.waiting', { n: waiting ?? 0 })}</span>
      <span className="visually-hidden">{t('sync.lastNever')}</span>
    </div>
  )
}
