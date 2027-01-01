import { z } from 'zod'
import type { StoreEvent, StoreEventType } from './events'
import type { Permission } from './permissions'

const permissions: Record<StoreEventType, Permission> = {
  'product.saved': 'product.add',
  'stock.received': 'stock.receive',
  'stock.adjusted': 'stock.adjust',
  'stock.counted': 'stock.adjust',
  'sale.created': 'sale.create',
  'sale.voided': 'sale.void',
  'settings.changed': 'settings.manage',
}

export const permissionForEvent = (type: StoreEventType): Permission => permissions[type]

/** An event as it travels between a device and the server. */
export interface WireEvent {
  id: string
  deviceId: string
  userId: string
  deviceSeq: number
  type: StoreEventType
  payload: unknown
  occurredAt: string
}

const id = z.string().min(1).max(100)

export const wireEventSchema = z.object({
  id,
  deviceId: id,
  userId: id,
  deviceSeq: z.number().int().min(1).max(2_000_000_000),
  type: z.enum(Object.keys(permissions) as [StoreEventType, ...StoreEventType[]]),
  payload: z.unknown(),
  occurredAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'not a date'),
})

export function toWire(e: StoreEvent): WireEvent {
  const { id, deviceId, userId, deviceSeq, type, payload, occurredAt } = e
  return { id, deviceId, userId, deviceSeq, type, payload, occurredAt }
}
