import { newId } from './ids'

describe('newId', () => {
  afterEach(() => vi.useRealTimers())

  it('makes a 36 character UUIDv7', () => {
    const id = newId()
    expect(id).toHaveLength(36)
    expect(id[14]).toBe('7')
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('sorts later ids after earlier ones', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-20T00:00:00Z'))
    const first = newId()
    vi.setSystemTime(new Date('2026-12-20T00:00:00.001Z'))
    const second = newId()
    expect(second > first).toBe(true)
  })
})
