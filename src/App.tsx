import { useEffect, useMemo, useState } from 'react'
import { openStoreDbSafely } from './db/safeOpen'
import type { StoreDb } from './db/schema'
import { t } from './i18n/t'
import { useSession } from './session'
import Shell from './ui/Shell'

type OpenState = { db: StoreDb } | { error: string } | null

export default function App({ open }: { open?: () => StoreDb }) {
  const user = useSession()
  const [state, setState] = useState<OpenState>(null)

  useEffect(() => {
    let cancelled = false
    void openStoreDbSafely(open).then((result) => {
      if (!cancelled) setState(result.ok ? { db: result.db } : { error: result.message })
    })
    return () => {
      cancelled = true
    }
  }, [open])

  const ctx = useMemo(() => (state && 'db' in state ? { db: state.db, user } : null), [state, user])

  return (
    <>
      <header className="app-header">
        <h1>{t('app.title')}</h1>
      </header>
      {state && 'error' in state && (
        <p role="alert" className="error screen">
          {state.error}
        </p>
      )}
      {ctx && <Shell ctx={ctx} />}
    </>
  )
}
