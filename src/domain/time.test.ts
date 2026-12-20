import { businessDay } from './time'

describe('businessDay', () => {
  it('uses the Manila calendar day (review focus 5)', () => {
    expect(businessDay('2026-12-20T15:30:00Z')).toBe('2026-12-20') // 11:30 pm Manila
    expect(businessDay('2026-12-20T16:10:00Z')).toBe('2026-12-21') // 12:10 am Manila
  })
})
