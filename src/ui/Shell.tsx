import { useContext, useEffect, useState } from 'react'
import type { Ctx } from '../commands'
import { requestPersistence } from '../db/safeOpen'
import { can } from '../domain/permissions'
import { t, type LabelKey } from '../i18n/t'
import { SessionContext } from '../session/context'
import AccountMenu from './AccountMenu'
import NavIcon from './NavIcon'
import OverviewScreen from './OverviewScreen'
import ReportsScreen from './ReportsScreen'
import StorageWarning from './StorageWarning'
import ProductsScreen from './ProductsScreen'
import SalesList from './SalesList'
import SellScreen from './SellScreen'
import SettingsScreen from './SettingsScreen'
import StockScreen from './StockScreen'
import SyncBadge from './SyncBadge'
import { useCart } from './useCart'

type Tab = 'sell' | 'products' | 'stock' | 'sales' | 'overview' | 'reports' | 'settings'

const tabs: { id: Tab; label: LabelKey }[] = [
  { id: 'sell', label: 'nav.sell' },
  { id: 'products', label: 'nav.products' },
  { id: 'stock', label: 'nav.stock' },
  { id: 'sales', label: 'nav.sales' },
  { id: 'overview', label: 'nav.overview' },
  { id: 'reports', label: 'nav.reports' },
  { id: 'settings', label: 'nav.settings' },
]

const COLLAPSE_KEY = 'sarisari.sidebarCollapsed'

export default function Shell({
  ctx,
  persist = requestPersistence,
}: {
  ctx: Ctx
  persist?: () => Promise<boolean>
}) {
  const [tab, setTab] = useState<Tab>('sell')
  const cartState = useCart()
  const session = useContext(SessionContext)
  const signedIn = session?.status === 'signedIn'
  const owner = can(ctx.user.role, 'settings.manage')
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === 'yes'
    } catch {
      return false
    }
  })

  function toggleSidebar() {
    setCollapsed(!collapsed)
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? 'no' : 'yes')
    } catch {
      // Remembered only until the app is closed.
    }
  }

  // Signed in, Settings lives in the account menu. Overview and Reports are for the owner.
  const visible = tabs.filter(({ id }) => {
    if (id === 'settings') return !signedIn
    if (id === 'overview' || id === 'reports') return owner
    return true
  })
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
    <div className={collapsed ? 'shell collapsed' : 'shell'}>
      <nav className="shell-nav" aria-label={t('nav.label')}>
        <button
          type="button"
          className="collapse-toggle"
          aria-expanded={!collapsed}
          aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
          onClick={toggleSidebar}
        >
          <NavIcon name={collapsed ? 'expand' : 'collapse'} />
        </button>
        {visible.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? 'page' : undefined}
            className={id === 'overview' || id === 'reports' ? 'wide-tab' : undefined}
            title={collapsed ? t(label) : undefined}
            onClick={() => setTab(id)}
          >
            <NavIcon name={id} />
            <span className="nav-label">{t(label)}</span>
          </button>
        ))}
        {session?.status === 'signedIn' && (
          <AccountMenu
            user={session.user}
            current={tab === 'settings' || tab === 'overview' || tab === 'reports'}
            pages={owner ? ['overview', 'reports', 'settings'] : ['settings']}
            onOpen={setTab}
            onSignOut={() => void session.signOut()}
          />
        )}
      </nav>
      <main className="shell-main">
        <SyncBadge db={ctx.db} />
        {persistent === false && <StorageWarning />}
        {tab === 'sell' && <SellScreen ctx={ctx} cartState={cartState} />}
        {tab === 'products' && <ProductsScreen ctx={ctx} />}
        {tab === 'stock' && <StockScreen ctx={ctx} />}
        {tab === 'sales' && <SalesList ctx={ctx} />}
        {tab === 'overview' && owner && <OverviewScreen ctx={ctx} />}
        {tab === 'reports' && owner && <ReportsScreen ctx={ctx} />}
        {tab === 'settings' && <SettingsScreen ctx={ctx} />}
      </main>
    </div>
  )
}
