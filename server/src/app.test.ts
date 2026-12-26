import { handleRequest, type Deps } from './app'
import { ApiError } from './errors'
import { errorResponse } from './http'

const deps = { db: undefined, setupCode: 'test-code' } as unknown as Deps
const get = (path: string) => handleRequest(new Request(`https://store.example${path}`), deps)

describe('handleRequest', () => {
  it('answers the health check', async () => {
    const res = await get('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(res.headers.get('cache-control')).toBe('no-store')
  })

  it('answers 404 with the error shape for an unknown API path', async () => {
    const res = await get('/api/nope')
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ error: { code: 'not_found' } })
  })

  it('answers 404 for a path outside /api', async () => {
    expect((await get('/anything-else')).status).toBe(404)
    expect((await get('/')).status).toBe(404)
  })
})

describe('errorResponse', () => {
  it('turns an ApiError into its status and code', async () => {
    const res = errorResponse(new ApiError(409, 'conflict', 'x'))
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: { code: 'conflict', message: 'x' } })
  })

  it('hides the details of an unexpected error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = errorResponse(new Error('postgres://user:secret@host/db failed'))
    expect(res.status).toBe(500)
    const text = await res.text()
    expect(text).toContain('server_error')
    expect(text).not.toContain('secret')
    expect(log).toHaveBeenCalled()
    log.mockRestore()
  })
})
