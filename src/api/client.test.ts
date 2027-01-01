import { ApiError, NetworkError, createApiClient } from './client'

const session = {
  token: 'tok',
  expiresAt: '2027-03-22T00:00:00Z',
  user: { id: 'u1', username: 'maria', displayName: 'Maria', role: 'owner' as const },
}

function respond(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function setup(fetchFn: typeof fetch, token: string | null = null) {
  return createApiClient({
    getToken: () => token,
    fetchFn,
    baseUrl: 'https://store.example',
    timeoutMs: 1000,
  })
}

describe('createApiClient', () => {
  it('posts the sign-in as JSON with the device details', async () => {
    const fetchFn = vi.fn(async () => respond(200, session))
    const api = setup(fetchFn as unknown as typeof fetch)
    const result = await api.login({
      username: 'maria',
      password: 'pw',
      deviceId: 'd1',
      deviceName: 'iPhone',
    })
    expect(result).toEqual(session)
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://store.example/api/auth/login')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      username: 'maria',
      password: 'pw',
      deviceId: 'd1',
      deviceName: 'iPhone',
    })
  })

  it('sends the token when there is one, and not otherwise', async () => {
    const fetchFn = vi.fn(async () => respond(200, { needsSetup: false }))
    await setup(fetchFn as unknown as typeof fetch, 'abc').status()
    await setup(fetchFn as unknown as typeof fetch, null).status()
    const withToken = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1]
    const without = (fetchFn.mock.calls[1] as unknown as [string, RequestInit])[1]
    expect((withToken.headers as Record<string, string>).authorization).toBe('Bearer abc')
    expect((without.headers as Record<string, string>).authorization).toBeUndefined()
  })

  it('turns an error answer into an ApiError with its code', async () => {
    const fetchFn = async () => respond(429, { error: { code: 'locked', message: 'Too many' } })
    const api = setup(fetchFn as unknown as typeof fetch)
    const error = await api
      .login({ username: 'a', password: 'b', deviceId: 'd', deviceName: 'n' })
      .catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 429, code: 'locked', message: 'Too many' })
  })

  it('treats an answer that is not the API’s JSON as a server error', async () => {
    const fetchFn = async () => new Response('<html>Bad gateway</html>', { status: 502 })
    const error = await setup(fetchFn as unknown as typeof fetch)
      .me()
      .catch((e) => e)
    expect(error).toMatchObject({ status: 502, code: 'server_error' })
  })

  it('throws NetworkError when there is no connection', async () => {
    const fetchFn = async () => {
      throw new TypeError('Failed to fetch')
    }
    const error = await setup(fetchFn as unknown as typeof fetch)
      .status()
      .catch((e) => e)
    expect(error).toBeInstanceOf(NetworkError)
  })

  it('throws NetworkError when the server never answers', async () => {
    vi.useFakeTimers()
    try {
      const fetchFn = (_url: string, init: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          ),
        )
      const pending = setup(fetchFn as unknown as typeof fetch)
        .status()
        .catch((e) => e)
      await vi.advanceTimersByTimeAsync(1001)
      expect(await pending).toBeInstanceOf(NetworkError)
    } finally {
      vi.useRealTimers()
    }
  })

  it('calls the user and device routes with the right paths and bodies', async () => {
    const fetchFn = vi.fn(async () => respond(200, { ok: true, users: [], devices: [], user: {} }))
    const api = setup(fetchFn as unknown as typeof fetch, 't')
    await api.resetPassword('u 1', 'new-password-1')
    await api.setActive('u1', false)
    await api.revokeDevice('dev/1')
    await api.restoreDevice('dev-2')
    const calls = fetchFn.mock.calls as unknown as [string, RequestInit][]
    expect(calls.map(([url]) => url)).toEqual([
      'https://store.example/api/users/u%201/password',
      'https://store.example/api/users/u1/active',
      'https://store.example/api/devices/dev%2F1/revoke',
      'https://store.example/api/devices/dev-2/restore',
    ])
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ newPassword: 'new-password-1' })
    expect(JSON.parse(String(calls[1][1].body))).toEqual({ active: false })
  })
})

describe('sync and photo calls', () => {
  const calls = (body: unknown, status = 200) => {
    const fetchFn = vi.fn(async () => respond(status, body))
    return { fetchFn, api: setup(fetchFn as unknown as typeof fetch, 'tok') }
  }
  const sent = (fetchFn: ReturnType<typeof calls>['fetchFn'], i = 0) => {
    const [url, init] = fetchFn.mock.calls[i] as unknown as [string, RequestInit]
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    return [init.method, url.replace('https://store.example', ''), body]
  }

  it('pushes and pulls events', async () => {
    const { api, fetchFn } = calls({ results: [], clockSkewMs: 0 })
    const input = { deviceTime: '2026-12-28T00:00:00.000Z', events: [] }
    expect(await api.pushEvents(input)).toEqual({ results: [], clockSkewMs: 0 })
    await api.pullEvents(7, 50)
    await api.pullEvents(0)
    expect(sent(fetchFn, 0)).toEqual(['POST', '/api/sync/push', input])
    expect(sent(fetchFn, 1)).toEqual(['GET', '/api/sync/pull?after=7&limit=50', undefined])
    expect(sent(fetchFn, 2)).toEqual(['GET', '/api/sync/pull?after=0', undefined])
  })

  it('puts and gets photos', async () => {
    const { api, fetchFn } = calls({ data: 'AAAA', bytes: 3 })
    await api.putPhoto('a b', 'AAAA')
    expect(sent(fetchFn)).toEqual(['PUT', '/api/photos/a%20b', { data: 'AAAA' }])
    expect(await api.getPhoto('a')).toEqual({ data: 'AAAA', bytes: 3 })
  })

  it('answers null for a missing photo but throws other errors', async () => {
    const error = { error: { code: 'x', message: 'x' } }
    expect(await calls(error, 404).api.getPhoto('a')).toBeNull()
    await expect(calls(error, 403).api.getPhoto('a')).rejects.toBeInstanceOf(ApiError)
  })
})
