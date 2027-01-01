import { NetworkError, type ApiClient } from '../api/client'
import type { Session } from '../api/types'

/** An ApiClient where every call fails as if offline, unless a test replaces it. */
export function makeFakeApi(overrides: Partial<ApiClient> = {}): ApiClient {
  const offline = async (): Promise<never> => {
    throw new NetworkError()
  }
  return {
    status: offline,
    setup: offline,
    login: offline,
    logout: offline,
    me: offline,
    changePassword: offline,
    listUsers: offline,
    createCashier: offline,
    resetPassword: offline,
    setActive: offline,
    listDevices: offline,
    revokeDevice: offline,
    restoreDevice: offline,
    pushEvents: offline,
    pullEvents: offline,
    putPhoto: offline,
    getPhoto: offline,
    ...overrides,
  }
}

export const ownerSession: Session = {
  token: 'owner-token',
  expiresAt: '2027-03-22T00:00:00.000Z',
  user: { id: 'u-owner', username: 'maria', displayName: 'Maria Santos', role: 'owner' },
}

export const cashierSession: Session = {
  token: 'cashier-token',
  expiresAt: '2027-03-22T00:00:00.000Z',
  user: { id: 'u-ana', username: 'ana', displayName: 'Ana Reyes', role: 'cashier' },
}
