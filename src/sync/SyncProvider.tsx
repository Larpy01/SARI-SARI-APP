import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { StoreDb } from '../db/schema'
import { useApi, useSession } from '../session/context'
import { SyncContext } from './context'
import { syncOnce, type SyncOutcome } from './engine'
import { INTERVAL_MS, msToNextMark } from './schedule'

export default function SyncProvider({
  db,
  children,
  sync = syncOnce,
}: {
  db: StoreDb
  children: ReactNode
  sync?: typeof syncOnce
}) {
  const session = useSession()
  const api = useApi()
  const userId = session.status === 'signedIn' ? session.user.id : null
  // Counted, because a run for the previous user can still be finishing.
  const [active, setActive] = useState(0)
  const [outcome, setOutcome] = useState<SyncOutcome | null>(null)
  const lastSyncAt = useLiveQuery(
    async () => ((await db.meta.get('lastSyncAt'))?.value as string | undefined) ?? null,
    [db],
  )

  const syncNow = useCallback(async () => {
    if (!userId) return
    setActive((n) => n + 1)
    try {
      const result = await sync({ db, api, user: { id: userId } })
      if (result.clockSkewMs !== null)
        await db.meta.put({ key: 'clockSkewMs', value: result.clockSkewMs })
      if (result.status === 'ok')
        await db.meta.put({ key: 'lastSyncAt', value: new Date().toISOString() })
      setOutcome(result)
    } catch {
      // The database was closed or is full. The next run tries again.
    } finally {
      setActive((n) => n - 1)
    }
  }, [db, api, userId, sync])

  useEffect(() => {
    if (!userId) return
    let timer: ReturnType<typeof setTimeout>
    const visible = () => document.visibilityState === 'visible'
    const schedule = () => {
      timer = setTimeout(() => {
        if (visible()) void syncNow()
        schedule()
      }, msToNextMark(Date.now()))
    }
    const online = () => void syncNow()
    const returned = async () => {
      if (!visible()) return
      try {
        const last = (await db.meta.get('lastSyncAt'))?.value as string | undefined
        if (!last || Date.now() - Date.parse(last) > INTERVAL_MS) void syncNow()
      } catch {
        // The database is closed. There is nothing to sync from.
      }
    }
    const onVisibility = () => void returned()
    // Just after this render, so the screen is drawn before syncing starts.
    const first = setTimeout(() => void syncNow(), 0)
    schedule()
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(first)
      clearTimeout(timer)
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [db, userId, syncNow])

  const value = useMemo(
    () => ({
      running: active > 0,
      outcome: userId ? outcome : null,
      lastSyncAt: lastSyncAt ?? null,
      syncNow: () => void syncNow(),
    }),
    [active, outcome, lastSyncAt, userId, syncNow],
  )
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>
}
