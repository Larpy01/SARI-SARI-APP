import type {
  AuthUser,
  DeviceDetails,
  DeviceSummary,
  PullResponse,
  PushResponse,
  Session,
  UserSummary,
  WireEvent,
} from './types'

export type { AuthUser, DeviceSummary, Session, UserSummary } from './types'

/** The server answered, but with an error. `code` is a stable word such as 'locked'. */
export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** No answer at all: no connection, or the server took too long. */
export class NetworkError extends Error {
  constructor(message = 'Could not reach the server') {
    super(message)
    this.name = 'NetworkError'
  }
}

export interface ApiClient {
  status(): Promise<{ needsSetup: boolean }>
  setup(
    input: DeviceDetails & {
      setupCode: string
      username: string
      displayName: string
      password: string
    },
  ): Promise<Session>
  login(input: {
    username: string
    password: string
    deviceId: string
    deviceName: string
  }): Promise<Session>
  logout(): Promise<void>
  me(): Promise<AuthUser>
  changePassword(currentPassword: string, newPassword: string): Promise<void>
  listUsers(): Promise<UserSummary[]>
  createCashier(input: {
    username: string
    displayName: string
    password: string
  }): Promise<UserSummary>
  resetPassword(userId: string, newPassword: string): Promise<void>
  setActive(userId: string, active: boolean): Promise<void>
  listDevices(): Promise<DeviceSummary[]>
  revokeDevice(deviceId: string): Promise<void>
  restoreDevice(deviceId: string): Promise<void>
  pushEvents(input: { deviceTime: string; events: WireEvent[] }): Promise<PushResponse>
  pullEvents(after: number, limit?: number): Promise<PullResponse>
  putPhoto(id: string, base64: string): Promise<void>
  getPhoto(id: string): Promise<{ data: string; bytes: number } | null>
}

export interface ApiOptions {
  getToken: () => string | null
  fetchFn?: typeof fetch
  baseUrl?: string
  /** The first request after the database has been asleep can take several seconds. */
  timeoutMs?: number
}

export function createApiClient(options: ApiOptions): ApiClient {
  const { getToken, baseUrl = '', timeoutMs = 15000 } = options
  // Called as a plain function (not as a method of this object), which fetch requires.
  const doFetch: typeof fetch = (input, init) => (options.fetchFn ?? fetch)(input, init)

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {}
    const token = getToken()
    if (token) headers.authorization = `Bearer ${token}`
    if (body !== undefined) headers['content-type'] = 'application/json'

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let response: Response
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      })
    } catch {
      throw new NetworkError()
    } finally {
      clearTimeout(timer)
    }

    let data: unknown = null
    try {
      data = await response.json()
    } catch {
      // not JSON: handled below
    }
    if (!response.ok) {
      const error = (data as { error?: { code?: string; message?: string } } | null)?.error
      throw new ApiError(
        response.status,
        error?.code ?? 'server_error',
        error?.message ?? 'The server could not do that',
      )
    }
    return data as T
  }

  const id = encodeURIComponent
  return {
    status: () => request('GET', '/api/auth/status'),
    setup: (input) => request('POST', '/api/auth/setup', input),
    login: (input) => request('POST', '/api/auth/login', input),
    logout: async () => {
      await request('POST', '/api/auth/logout')
    },
    me: async () => (await request<{ user: AuthUser }>('GET', '/api/me')).user,
    changePassword: async (currentPassword, newPassword) => {
      await request('POST', '/api/me/password', { currentPassword, newPassword })
    },
    listUsers: async () => (await request<{ users: UserSummary[] }>('GET', '/api/users')).users,
    createCashier: async (input) =>
      (await request<{ user: UserSummary }>('POST', '/api/users', input)).user,
    resetPassword: async (userId, newPassword) => {
      await request('POST', `/api/users/${id(userId)}/password`, { newPassword })
    },
    setActive: async (userId, active) => {
      await request('POST', `/api/users/${id(userId)}/active`, { active })
    },
    listDevices: async () =>
      (await request<{ devices: DeviceSummary[] }>('GET', '/api/devices')).devices,
    revokeDevice: async (deviceId) => {
      await request('POST', `/api/devices/${id(deviceId)}/revoke`)
    },
    restoreDevice: async (deviceId) => {
      await request('POST', `/api/devices/${id(deviceId)}/restore`)
    },
    pushEvents: (input) => request('POST', '/api/sync/push', input),
    pullEvents: (after, limit) =>
      request(
        'GET',
        `/api/sync/pull?after=${after}${limit === undefined ? '' : `&limit=${limit}`}`,
      ),
    putPhoto: async (photoId, data) => {
      await request('PUT', `/api/photos/${id(photoId)}`, { data })
    },
    getPhoto: async (photoId) => {
      try {
        return await request('GET', `/api/photos/${id(photoId)}`)
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null
        throw error
      }
    },
  }
}
