import { ALL_PERMISSIONS, can, type Permission } from './permissions'

describe('can', () => {
  it('stops a cashier from owner-only actions', () => {
    const ownerOnly: Permission[] = [
      'product.price',
      'cost.view',
      'sales.history',
      'sale.void',
      'stock.adjust',
      'settings.manage',
    ]
    for (const p of ownerOnly) expect(can('cashier', p)).toBe(false)
  })

  it('lets a cashier do the shop-floor actions', () => {
    const allowed: Permission[] = ['sale.create', 'product.add', 'stock.receive']
    for (const p of allowed) expect(can('cashier', p)).toBe(true)
  })

  it('lets the owner do everything', () => {
    for (const p of ALL_PERMISSIONS) expect(can('owner', p)).toBe(true)
  })
})
