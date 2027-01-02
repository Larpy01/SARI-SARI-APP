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
  'money.counted': 'money.count',
  'cash.withdrawn': 'money.record',
  'cash.entry': 'money.record',
  'load.sale': 'money.record',
  'load.topup': 'money.manage',
  'customer.saved': 'utang.give',
  'utang.payment': 'utang.receive',
  'fees.changed': 'settings.manage',
  'load.settings': 'settings.manage',
}

export const permissionForEvent = (type: StoreEventType): Permission => permissions[type]

/** Everything the sender needs. Some types need more, depending on what the record says. */
export function permissionsFor(type: StoreEventType, payload: unknown): Permission[] {
  const p = payload as { account?: string; payment?: { method?: string } }
  const needed = [permissions[type]]
  // A cashier counts the drawer only, and never gives credit.
  if (type === 'money.counted' && p.account !== 'drawer') needed.push('money.manage')
  if (type === 'sale.created' && p.payment?.method === 'utang') needed.push('utang.give')
  return needed
}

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
