import { useEffect, useRef, useState } from 'react'
import type { AuthUser } from '../api/types'
import { LANGUAGES, t, useLanguage } from '../i18n/t'
import LanguageChoice from './LanguageChoice'
import NavIcon from './NavIcon'
import ThemeSwitch from './ThemeSwitch'

type MenuPage = 'products' | 'stock' | 'reports' | 'settings'

/** The signed-in person at the bottom of the sidebar, with Settings and Sign out. */
export default function AccountMenu({
  user,
  current,
  pages,
  lowCount,
  onOpen,
  onSignOut,
}: {
  user: AuthUser
  current: boolean
  pages: MenuPage[]
  lowCount: number
  onOpen: (page: MenuPage) => void
  onSignOut: () => void
}) {
  const [open, setOpen] = useState(false)
  const [languagesOpen, setLanguagesOpen] = useState(false)
  const language = useLanguage()
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      toggle.current?.focus()
    }
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])

  function pageButton(page: MenuPage) {
    return (
      <button
        key={page}
        type="button"
        onClick={() => {
          setOpen(false)
          onOpen(page)
        }}
      >
        <NavIcon name={page} />
        {t(`nav.${page}`)}
        {page === 'stock' && lowCount > 0 && (
          <span className="count" aria-hidden="true">
            {lowCount}
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="account" ref={root}>
      {open && (
        <div className="account-menu" id="account-menu">
          <p className="account-username">{user.username}</p>
          {pages.filter((page) => page === 'settings').map((page) => pageButton(page))}
          <button
            type="button"
            className="language-toggle"
            aria-expanded={languagesOpen}
            onClick={() => setLanguagesOpen((value) => !value)}
          >
            <NavIcon name="language" />
            {t('lang.title')}
            <span className="chosen">{LANGUAGES.find(({ id }) => id === language)?.name}</span>
            <NavIcon name="chevron" />
          </button>
          {languagesOpen && <LanguageChoice />}
          <ThemeSwitch />
          <div className="phone-only menu-pages">
            {pages.filter((page) => page !== 'settings').map((page) => pageButton(page))}
          </div>
          <hr />
          <button type="button" className="sign-out" onClick={onSignOut}>
            <NavIcon name="signOut" />
            {t('account.signOut')}
          </button>
          <p className="account-note">{t('account.signInAgainNote')}</p>
        </div>
      )}
      <button
        type="button"
        ref={toggle}
        className={current ? 'account-toggle current' : 'account-toggle'}
        aria-expanded={open}
        aria-controls={open ? 'account-menu' : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="avatar" aria-hidden="true">
          {user.displayName.slice(0, 1).toUpperCase()}
        </span>
        <span className="more-label">{t('nav.more')}</span>
        {lowCount > 0 && (
          <span className="count phone-only" aria-hidden="true">
            {lowCount}
          </span>
        )}
        <span className="account-name">
          {user.displayName}
          <small>{t(user.role === 'owner' ? 'role.owner' : 'role.cashier')}</small>
        </span>
        <NavIcon name="updown" />
      </button>
    </div>
  )
}
