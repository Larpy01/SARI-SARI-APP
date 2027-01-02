import { useLiveQuery } from 'dexie-react-hooks'
import { useContext, useEffect, useRef, useState } from 'react'
import type { Ctx } from '../commands'
import { availablePieces } from '../db/projections'
import { requestPersistence } from '../db/safeOpen'
import { can } from '../domain/permissions'
import { t, type LabelKey } from '../i18n/t'
import { SessionContext } from '../session/context'
import AccountMenu from './AccountMenu'
import NavIcon from './NavIcon'
import OverviewScreen from './OverviewScreen'
import PageHeader from './PageHeader'
import ReportsScreen from './ReportsScreen'
import StorageWarning from './StorageWarning'
import ProductsScreen from './ProductsScreen'
import SalesList from './SalesList'
import SellScreen from './SellScreen'
import CashScreen from './CashScreen'
import SettingsScreen, { type SettingsSection } from './SettingsScreen'
import StockScreen from './StockScreen'
import SyncBadge from './SyncBadge'
import ThemeSwitch from './ThemeSwitch'
import { useCart } from './useCart'

type Tab = 'cash' | 'sell' | 'products' | 'stock' | 'sales' | 'overview' | 'reports' | 'settings'

// Sidebar sections, in order. Settings has no heading: signed in, it lives in the account menu.
const groups: { id: string; label?: LabelKey; pages: { id: Tab; label: LabelKey }[] }[] = [
  {
    id: 'overview',
    label: 'nav.groupOverview',
    pages: [{ id: 'overview', label: 'nav.overview' }],
  },
  {
    id: 'sales',
    label: 'nav.groupSales',
    pages: [
      { id: 'sell', label: 'nav.sell' },
      { id: 'sales', label: 'nav.sales' },
    ],
  },
  {
    id: 'money',
    label: 'nav.groupMoney',
    pages: [{ id: 'cash', label: 'nav.cash' }],
  },
  {
    id: 'inventory',
    label: 'nav.groupInventory',
    pages: [
      { id: 'products', label: 'nav.products' },
      { id: 'stock', label: 'nav.stock' },
    ],
  },
  { id: 'reports', label: 'nav.groupReports', pages: [{ id: 'reports', label: 'nav.reports' }] },
  { id: 'settings', pages: [{ id: 'settings', label: 'nav.settings' }] },
]

// A phone's tab bar holds the everyday pages. The rest are under More.
const WIDE_ONLY = ['products', 'stock', 'reports'] as const
const underMore = (tab: Tab) => (WIDE_ONLY as readonly Tab[]).includes(tab)

const titles = Object.fromEntries(
  groups.flatMap((group) => group.pages.map((page) => [page.id, page.label])),
) as Record<Tab, LabelKey>

const COLLAPSE_KEY = 'sarisari.sidebarCollapsed'

export default function Shell({
  ctx,
  persist = requestPersistence,
}: {
  ctx: Ctx
  persist?: () => Promise<boolean>
}) {
  const owner = can(ctx.user.role, 'settings.manage')
  // The Dashboard is the first page, for those who may see it.
  const [chosen, setTab] = useState<Tab>(owner ? 'overview' : 'sell')
  // A role can change while the app is open.
  const tab: Tab = !owner && (chosen === 'overview' || chosen === 'reports') ? 'sell' : chosen
  // Where closing Settings goes back to.
  const [back, setBack] = useState<Tab>(chosen)
  const cartState = useCart()
  const session = useContext(SessionContext)
  const signedIn = session?.status === 'signedIn'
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

  const lowCount = useLiveQuery(async () => {
    const stock = new Map((await ctx.db.stock.toArray()).map((r) => [r.productId, r]))
    return (await ctx.db.products.toArray()).filter(
      (p) => p.active && availablePieces(stock.get(p.productId)) <= p.reorderLevel,
    ).length
  }, [ctx.db])

  // The sidebar search opens Sell with the words filled in.
  const [find, setFind] = useState('')
  const [asked, setAsked] = useState({ text: '', n: 0 })
  const findInput = useRef<HTMLInputElement>(null)
  const focusFind = useRef(false)
  useEffect(() => {
    if (!collapsed && focusFind.current) findInput.current?.focus()
    focusFind.current = false
  }, [collapsed])

  const [section, setSection] = useState<SettingsSection>('account')

  function go(next: Tab, settings: SettingsSection = 'account') {
    setSection(settings)
    if (next === 'settings' && tab !== 'settings') setBack(tab)
    setTab(next)
    setAsked((now) => ({ text: '', n: now.n }))
  }

  // Signed in, Settings lives in the account menu. Overview and Reports are for the owner.
  const visible = groups.filter(({ id }) => {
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
        <div className="brand">
          <span className="logo" aria-hidden="true">
            <NavIcon name="store" />
          </span>
          <span className="brand-name">{t('app.title')}</span>
          <button
            type="button"
            className="collapse-toggle"
            aria-expanded={!collapsed}
            aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
            onClick={toggleSidebar}
          >
            <NavIcon name={collapsed ? 'expand' : 'collapse'} />
          </button>
        </div>
        {collapsed ? (
          <button
            type="button"
            className="find-button"
            aria-label={t('nav.search')}
            onClick={() => {
              focusFind.current = true
              toggleSidebar()
            }}
          >
            <NavIcon name="search" />
          </button>
        ) : (
          <form
            className="find"
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              setTab('sell')
              setAsked((now) => ({ text: find.trim(), n: now.n + 1 }))
              setFind('')
            }}
          >
            <NavIcon name="search" />
            <input
              ref={findInput}
              type="search"
              aria-label={t('nav.search')}
              placeholder={t('nav.searchShort')}
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </form>
        )}
        <div className="nav-scroll">
          {visible.map((group) => (
            <div
              key={group.id}
              className="nav-group"
              role="group"
              aria-labelledby={group.label ? `nav-group-${group.id}` : undefined}
            >
              {group.label && (
                <p className="nav-heading" id={`nav-group-${group.id}`}>
                  {t(group.label)}
                </p>
              )}
              {group.pages.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-current={tab === id ? 'page' : undefined}
                  className={underMore(id) ? 'wide-tab' : undefined}
                  title={collapsed ? t(label) : undefined}
                  aria-describedby={id === 'stock' && lowCount ? 'low-count' : undefined}
                  onClick={() => go(id)}
                >
                  <NavIcon name={id} />
                  <span className="nav-label">{t(label)}</span>
                  {id === 'stock' && !!lowCount && (
                    <span className="count" aria-hidden="true">
                      {lowCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </div>
        {!!lowCount && (
          <span id="low-count" className="visually-hidden">
            {t('report.lowStock')}: {lowCount}
          </span>
        )}
        {session?.status === 'signedIn' && (
          <AccountMenu
            user={session.user}
            current={tab === 'settings' || underMore(tab)}
            pages={
              owner
                ? ['settings', 'products', 'stock', 'reports']
                : ['settings', 'products', 'stock']
            }
            lowCount={lowCount ?? 0}
            onOpen={go}
            onSignOut={() => void session.signOut()}
          />
        )}
        {!signedIn && <ThemeSwitch className="rail-switch" />}
      </nav>
      <main className="shell-main">
        {tab !== 'settings' && (
          <PageHeader title={t(titles[tab])}>
            <SyncBadge db={ctx.db} onOpen={signedIn ? () => go('settings', 'sync') : undefined} />
          </PageHeader>
        )}
        {persistent === false && <StorageWarning />}
        {tab === 'sell' && (
          <SellScreen key={asked.n} ctx={ctx} cartState={cartState} initialSearch={asked.text} />
        )}
        {tab === 'products' && <ProductsScreen ctx={ctx} />}
        {tab === 'stock' && <StockScreen ctx={ctx} />}
        {tab === 'cash' && <CashScreen ctx={ctx} />}
        {tab === 'sales' && <SalesList ctx={ctx} />}
        {tab === 'overview' && owner && <OverviewScreen ctx={ctx} />}
        {tab === 'reports' && owner && <ReportsScreen ctx={ctx} />}
        {tab === 'settings' && (
          <SettingsScreen
            key={section}
            ctx={ctx}
            initialSection={section}
            onClose={() => go(back)}
          />
        )}
      </main>
    </div>
  )
}
