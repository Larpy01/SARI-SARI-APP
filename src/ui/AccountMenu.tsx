import { useEffect, useRef, useState } from 'react'
import type { AuthUser } from '../api/types'
import { LANGUAGES, setLanguage, t, useLanguage } from '../i18n/t'
import NavIcon from './NavIcon'
import ThemeSwitch from './ThemeSwitch'

/** The signed-in person at the bottom of the sidebar, with Settings and Sign out. */
export default function AccountMenu({
  user,
  current,
  pages,
  onOpen,
  onSignOut,
}: {
  user: AuthUser
  current: boolean
  pages: ('overview' | 'reports' | 'settings')[]
  onOpen: (page: 'overview' | 'reports' | 'settings') => void
  onSignOut: () => void
}) {
  const [open, setOpen] = useState(false)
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

  return (
    <div className="account" ref={root}>
      {open && (
        <div className="account-menu" id="account-menu">
          <p className="account-username">{user.username}</p>
          {pages.map((page) => (
            <button
              key={page}
              type="button"
              className={page === 'settings' ? undefined : 'phone-only'}
              onClick={() => {
                setOpen(false)
                onOpen(page)
              }}
            >
              <NavIcon name={page} />
              {t(`nav.${page}`)}
            </button>
          ))}
          <ThemeSwitch className="phone-only" />
          <div className="languages" role="group" aria-label={t('lang.title')}>
            <p>{t('lang.title')}</p>
            {LANGUAGES.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                lang={id}
                aria-pressed={language === id}
                onClick={() => setLanguage(id)}
              >
                {name}
              </button>
            ))}
          </div>
          <button type="button" onClick={onSignOut}>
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
        <span className="account-name">
          {user.displayName}
          <small>{t(user.role === 'owner' ? 'role.owner' : 'role.cashier')}</small>
        </span>
      </button>
    </div>
  )
}
