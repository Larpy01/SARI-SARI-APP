import type { ReactNode } from 'react'
import { t } from '../i18n/t'
import NavIcon from './NavIcon'

/** The frame of the sign-in and first-owner screens: a store counter under its striped awning. */
export default function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="auth">
      <section className="auth-card">
        <div className="awning" aria-hidden="true" />
        <div className="auth-body">
          <div className="auth-brand">
            <span className="auth-logo" aria-hidden="true">
              <NavIcon name="store" />
            </span>
            <span className="auth-name">{t('app.title')}</span>
          </div>
          <h2>{title}</h2>
          {children}
        </div>
      </section>
    </main>
  )
}
