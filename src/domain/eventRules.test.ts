import { permissionForEvent, toWire, wireEventSchema } from './eventRules'
import type { StoreEvent } from './events'

const valid = {
  id: 'e1',
  deviceId: 'd1',
  userId: 'u1',
  deviceSeq: 1,
  type: 'sale.created',
  payload: {},
  occurredAt: '2026-12-28T01:00:00.000Z',
}

describe('event rules', () => {
  it('names the permission for each event type', () => {
    expect(permissionForEvent('product.saved')).toBe('product.add')
    expect(permissionForEvent('stock.received')).toBe('stock.receive')
    expect(permissionForEvent('stock.adjusted')).toBe('stock.adjust')
    expect(permissionForEvent('stock.counted')).toBe('stock.adjust')
    expect(permissionForEvent('sale.created')).toBe('sale.create')
    expect(permissionForEvent('sale.voided')).toBe('sale.void')
    expect(permissionForEvent('settings.changed')).toBe('settings.manage')
  })

  it('checks the shape of a sent event', () => {
    expect(wireEventSchema.safeParse(valid).success).toBe(true)
    for (const bad of [{ type: 'x' }, { id: '' }, { deviceSeq: 0 }, { occurredAt: 'not a date' }])
      expect(wireEventSchema.safeParse({ ...valid, ...bad }).success).toBe(false)
  })

  it('sends only the seven wire fields', () => {
    const local = { ...valid, syncState: 'confirmed', serverSeq: 3 } as unknown as StoreEvent
    expect(toWire(local)).toEqual(valid)
  })
})
