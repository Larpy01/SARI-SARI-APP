import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { guessDeviceName } from '../api/deviceName'
import { ApiError, type ApiClient } from '../api/client'
import type { AuthUser, Session } from '../api/types'
import { ensureDevice } from '../db/eventStore'
import type { StoreDb } from '../db/schema'
import { ApiContext, SessionContext, type SessionState } from './context'
import { clearSession, loadSession, saveSession } from './store'
import type { SetupInput } from './context'

type Internal =
  | { kind: 'loading' }
  | { kind: 'signedOut'; needsSetup: boolean | null; offline: boolean }
  | { kind: 'signedIn'; user: AuthUser; rejected: boolean }

export function SessionProvider({
  db,
  api,
  onTokenChange,
  children,
}: {
  db: StoreDb
  api: ApiClient
  /** Called with the token to use for API calls, or null when signed out. */
  onTokenChange: (token: string | null) => void
  children: ReactNode
}) {
  const [state, setState] = useState<Internal>({ kind: 'loading' })
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const checkStatus = useCallback(async () => {
    try {
      const { needsSetup } = await api.status()
      if (mounted.current) setState({ kind: 'signedOut', needsSetup, offline: false })
    } catch {
      // Not reachable, or the server had a problem: either way we cannot sign in right now.
      if (mounted.current) setState({ kind: 'signedOut', needsSetup: null, offline: true })
    }
  }, [api])

  useEffect(() => {
    void (async () => {
      // An unreadable database counts as signed out, so the app never stays on "Loading".
      const stored = await loadSession(db).catch(() => null)
      if (!mounted.current) return
      if (!stored) return checkStatus()
      onTokenChange(stored.token)
      setState({ kind: 'signedIn', user: stored.user, rejected: false })
      // The app is already usable. Ask the server in the background whether anything changed.
      try {
        const user = await api.me()
        await saveSession(db, { ...stored, user })
        if (mounted.current) setState({ kind: 'signedIn', user, rejected: false })
      } catch (error) {
        if (error instanceof ApiError && error.status === 401 && mounted.current) {
          setState((s) => (s.kind === 'signedIn' ? { ...s, rejected: true } : s))
        }
        // no connection: nothing to do, the stored sign-in keeps working
      }
    })()
  }, [db, api, checkStatus, onTokenChange])

  const finishSignIn = useCallback(
    async (session: Session) => {
      await saveSession(db, session)
      onTokenChange(session.token)
      if (mounted.current) setState({ kind: 'signedIn', user: session.user, rejected: false })
    },
    [db, onTokenChange],
  )

  const deviceDetails = useCallback(async () => {
    const { deviceId } = await ensureDevice(db)
    return { deviceId, deviceName: guessDeviceName(navigator.userAgent, navigator.maxTouchPoints) }
  }, [db])

  const signIn = useCallback(
    async (username: string, password: string) => {
      const device = await deviceDetails()
      await finishSignIn(await api.login({ username, password, ...device }))
    },
    [api, deviceDetails, finishSignIn],
  )

  const setup = useCallback(
    async (input: SetupInput) => {
      const device = await deviceDetails()
      await finishSignIn(await api.setup({ ...input, ...device }))
    },
    [api, deviceDetails, finishSignIn],
  )

  const signOut = useCallback(async () => {
    try {
      await api.logout()
    } catch {
      // Offline or already rejected. The device forgets the sign-in either way.
    }
    await clearSession(db)
    onTokenChange(null)
    await checkStatus()
  }, [api, db, onTokenChange, checkStatus])

  const value = useMemo<SessionState>(() => {
    if (state.kind === 'loading') return { status: 'loading' }
    if (state.kind === 'signedOut') {
      return {
        status: 'signedOut',
        needsSetup: state.needsSetup,
        offline: state.offline,
        retry: () => void checkStatus(),
        signIn,
        setup,
      }
    }
    return { status: 'signedIn', user: state.user, rejected: state.rejected, signOut }
  }, [state, checkStatus, signIn, setup, signOut])

  return (
    <ApiContext.Provider value={api}>
      <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
    </ApiContext.Provider>
  )
}
