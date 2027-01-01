import { t } from '../i18n/t'
import NavIcon from './NavIcon'
import { setTheme, useTheme } from './theme'

export default function ThemeSwitch({ className = '' }: { className?: string }) {
  const dark = useTheme() === 'dark'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      className={`theme-switch ${className}`}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <NavIcon name={dark ? 'moon' : 'sun'} />
      <span className="nav-label">{t('theme.dark')}</span>
      <span className="switch" aria-hidden="true" />
    </button>
  )
}
