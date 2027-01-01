import { createContext, useContext } from 'react'
import type { SyncOutcome } from './engine'

export interface SyncState {
  running: boolean
  outcome: SyncOutcome | null
  /** When everything was last sent and received. */
  lastSyncAt: string | null
  syncNow(): void
}

export const SyncContext = createContext<SyncState | null>(null)

/** null where nothing can sync, such as before anyone has signed in. */
export const useSync = (): SyncState | null => useContext(SyncContext)
