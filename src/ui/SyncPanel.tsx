import { useLiveQuery } from 'dexie-react-hooks'
import type { Ctx } from '../commands'
import type { StoreDb } from '../db/schema'
import { can } from '../domain/permissions'
import { t } from '../i18n/t'
import { useSync } from '../sync/context'
import MaintenancePanel from './MaintenancePanel'
import RestorePanel from './RestorePanel'
import NeedsAttention from './NeedsAttention'
import { lastSynced } from './syncText'

const CLOCK_LIMIT_MS = 2 * 60_000

export default function SyncPanel({ db, user }: { db: StoreDb; user: Ctx['user'] }) {
  const sync = useSync()
  const counts = useLiveQuery(async () => {
    const pending = await db.events.where('syncState').equals('pending').toArray()
    return { all: pending.length, others: pending.filter((e) => e.userId !== user.id).length }
  }, [db, user.id])
  const skew = useLiveQuery(
    async () => (await db.meta.get('clockSkewMs'))?.value as number | undefined,
    [db],
  )
  const status = sync?.outcome?.status

  return (
    <>
      <section className="panel">
        <h2>{t('sync.title')}</h2>
        <p>{lastSynced(sync?.lastSyncAt)}</p>
        <p>{t('sync.waiting', { n: counts?.all ?? 0 })}</p>
        {!!counts?.others && <p>{t('sync.others', { n: counts.others })}</p>}
        {skew !== undefined && Math.abs(skew) > CLOCK_LIMIT_MS && (
          <p role="alert" className="error">
            {t('sync.clock', { n: Math.round(Math.abs(skew) / 60_000) })}
          </p>
        )}
        {status === 'offline' && <p>{t('sync.offlineNote')}</p>}
        {status === 'signed_out' && (
          <p role="alert" className="error">
            {t('sync.signedOut')}
          </p>
        )}
        {status === 'error' && (
          <p role="alert" className="error">
            {t('sync.failed')}
          </p>
        )}
        {status === 'needs_fresh' && (
          <p role="alert" className="error">
            {t('sync.needsFresh')}
          </p>
        )}
        <button
          type="button"
          className="primary"
          disabled={!sync || sync.running}
          onClick={sync?.syncNow}
        >
          {sync?.running ? t('sync.running') : t('sync.now')}
        </button>
        <NeedsAttention db={db} />
      </section>
      {can(user.role, 'settings.manage') && (
        <>
          <MaintenancePanel db={db} />
          <RestorePanel db={db} />
        </>
      )}
    </>
  )
}
