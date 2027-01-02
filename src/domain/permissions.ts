export type Role = 'owner' | 'cashier'

export type Permission =
  | 'sale.create'
  | 'sale.void'
  | 'product.add'
  | 'product.price'
  | 'cost.view'
  | 'sales.history'
  | 'stock.receive'
  | 'stock.adjust'
  | 'settings.manage'
  | 'money.record'
  | 'money.count'
  | 'money.manage'
  | 'utang.give'
  | 'utang.receive'

export const ALL_PERMISSIONS: Permission[] = [
  'sale.create',
  'sale.void',
  'product.add',
  'product.price',
  'cost.view',
  'sales.history',
  'stock.receive',
  'stock.adjust',
  'settings.manage',
  'money.record',
  'money.count',
  'money.manage',
  'utang.give',
  'utang.receive',
]

const cashierPermissions: ReadonlySet<Permission> = new Set<Permission>([
  'sale.create',
  'product.add',
  'stock.receive',
  'money.record',
  'money.count',
  'utang.receive',
])

export function can(role: Role, permission: Permission): boolean {
  return role === 'owner' ? true : cashierPermissions.has(permission)
}
