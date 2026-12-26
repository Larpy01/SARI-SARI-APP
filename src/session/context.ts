import { createContext, useContext } from 'react'
import type { ApiClient } from '../api/client'
import type { AuthUser } from '../api/types'

export interface SetupInput {
  setupCode: string
  username: string
  displayName: string
  password: string
}

export type SessionState =
  | { status: 'loading' }
  | {
      status: 'signedOut'
      /** null until the server has answered */
      needsSetup: boolean | null
      /** true when the server could not be reached */
      offline: boolean
      retry(): void
      signIn(username: string, password: string): Promise<void>
      setup(input: SetupInput): Promise<void>
    }
  | {
      status: 'signedIn'
      user: AuthUser
      /** the server says this sign-in is no longer valid; the device keeps working locally */
      rejected: boolean
      signOut(): Promise<void>
    }

export type SignedOutState = Extract<SessionState, { status: 'signedOut' }>

export const SessionContext = createContext<SessionState | null>(null)
export const ApiContext = createContext<ApiClient | null>(null)

export function useSession(): SessionState {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession needs a SessionProvider')
  return value
}

export function useApi(): ApiClient {
  const value = useContext(ApiContext)
  if (!value) throw new Error('useApi needs a SessionProvider')
  return value
}
