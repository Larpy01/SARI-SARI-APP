import { useEffect, useMemo, useState } from 'react'
import { createApiClient, type ApiClient } from './api/client'
import { createTokenHolder } from './api/token'
import { openStoreDbSafely } from './db/safeOpen'
import type { StoreDb } from './db/schema'
import { t, useLanguage } from './i18n/t'
import { useSession } from './session/context'
import { SessionProvider } from './session/SessionProvider'
import SetupScreen from './ui/SetupScreen'
import Shell from './ui/Shell'
import Skeleton from './ui/Skeleton'
import SyncProvider from './sync/SyncProvider'
import SignInScreen from './ui/SignInScreen'

type OpenState = { db: StoreDb } | { error: string } | null

/** Decides what to show: the app when signed in, otherwise the sign-in or first-owner screen. */
function Gate({ db }: { db: StoreDb }) {
  const session = useSession()
  const userId = session.status === 'signedIn' ? session.user.id : null
  const role = session.status === 'signedIn' ? session.user.role : null
  const ctx = useMemo(
    () => (userId && role ? { db, user: { id: userId, role } } : null),
    [db, userId, role],
  )

  if (session.status === 'loading') {
    return (
      <div className="screen">
        <Skeleton />
      </div>
    )
  }
  if (session.status === 'signedOut') {
    return session.needsSetup ? (
      <SetupScreen session={session} />
    ) : (
      <SignInScreen session={session} />
    )
  }
  return (
    <>
      {session.rejected && (
        <p className="banner">
          {t('session.rejected')}{' '}
          <button type="button" onClick={() => void session.signOut()}>
            {t('session.signInAgain')}
          </button>
        </p>
      )}
      {ctx && (
        <SyncProvider db={db}>
          <Shell ctx={ctx} />
        </SyncProvider>
      )}
    </>
  )
}

export default function App({ open, api: apiOverride }: { open?: () => StoreDb; api?: ApiClient }) {
  useLanguage() // a new language re-renders everything below
  const [state, setState] = useState<OpenState>(null)
  const [token] = useState(createTokenHolder)
  const api = useMemo(
    () => apiOverride ?? createApiClient({ getToken: token.get }),
    [apiOverride, token],
  )

  useEffect(() => {
    let cancelled = false
    void openStoreDbSafely(open).then((result) => {
      if (!cancelled) setState(result.ok ? { db: result.db } : { error: result.message })
    })
    return () => {
      cancelled = true
    }
  }, [open])

  return (
    <>
      <header className="app-header">
        <h1>{t('app.title')}</h1>
      </header>
      {!state && (
        <div className="screen">
          <Skeleton />
        </div>
      )}
      {state && 'error' in state && (
        <p role="alert" className="error screen">
          {state.error}
        </p>
      )}
      {state && 'db' in state && (
        <SessionProvider db={state.db} api={api} onTokenChange={token.set}>
          <Gate db={state.db} />
        </SessionProvider>
      )}
    </>
  )
}
