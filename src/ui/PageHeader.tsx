import type { ReactNode } from 'react'
import { t } from '../i18n/t'
import NavIcon from './NavIcon'

// Read at each render, so the date moves on after midnight.
const todayText = () =>
  new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' })

/** The top of every page: where you are, today's date, and how the sync is doing. */
export default function PageHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="page-header">
      <div className="page-top">
        <span className="logo" aria-hidden="true">
          <NavIcon name="store" />
        </span>
        <div className="page-heading">
          <h2>{title}</h2>
          <p>
            <span className="page-store">{t('app.title')}</span>
            <span>{todayText()}</span>
          </p>
        </div>
        {children}
      </div>
      <div className="awning-strip" aria-hidden="true" />
    </header>
  )
}
