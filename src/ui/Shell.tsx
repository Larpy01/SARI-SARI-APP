import { useEffect, useState } from 'react'
import type { Ctx } from '../commands'
import { requestPersistence } from '../db/safeOpen'
import { t, type LabelKey } from '../i18n/t'
import ProductsScreen from './ProductsScreen'
import SalesList from './SalesList'
import SellScreen from './SellScreen'
import SettingsScreen from './SettingsScreen'
import StockScreen from './StockScreen'
import SyncBadge from './SyncBadge'

type Tab = 'sell' | 'products' | 'stock' | 'sales' | 'settings'

const tabs: { id: Tab; label: LabelKey }[] = [
  { id: 'sell', label: 'nav.sell' },
  { id: 'products', label: 'nav.products' },
  { id: 'stock', label: 'nav.stock' },
  { id: 'sales', label: 'nav.sales' },
  { id: 'settings', label: 'nav.settings' },
]

export default function Shell({
  ctx,
  persist = requestPersistence,
}: {
  ctx: Ctx
  persist?: () => Promise<boolean>
}) {
  const [tab, setTab] = useState<Tab>('sell')
  const [persistent, setPersistent] = useState<boolean | null>(null)

  useEffect(() => {
    let cancelled = false
    void persist().then((granted) => {
      if (!cancelled) setPersistent(granted)
    })
    return () => {
      cancelled = true
    }
  }, [persist])

  return (
    <div className="shell">
      <nav className="shell-nav" aria-label={t('nav.label')}>
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? 'page' : undefined}
            className={tab === id ? 'primary' : ''}
            onClick={() => setTab(id)}
          >
            {t(label)}
          </button>
        ))}
      </nav>
      <div className="shell-main">
        <SyncBadge db={ctx.db} />
        {persistent === false && <p className="banner">{t('storage.notPersistent')}</p>}
        {tab === 'sell' && <SellScreen ctx={ctx} />}
        {tab === 'products' && <ProductsScreen ctx={ctx} />}
        {tab === 'stock' && <StockScreen ctx={ctx} />}
        {tab === 'sales' && <SalesList ctx={ctx} />}
        {tab === 'settings' && <SettingsScreen ctx={ctx} />}
      </div>
    </div>
  )
}
