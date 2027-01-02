import { useState } from 'react'
import { ApiError, NetworkError, type ApiClient } from '../api/client'
import type { AuthUser } from '../api/types'
import { t } from '../i18n/t'
import { isStrongPassword } from '../domain/passwordRules'
import PasswordRules, { MatchHint } from './PasswordRules'
import PasswordInput from './PasswordInput'

export default function AccountPanel({
  user,
  deviceName,
  deviceCode,
  api,
  onSignOut,
}: {
  user: AuthUser
  deviceName: string
  deviceCode: string
  api: ApiClient
  onSignOut: () => void
}) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  async function onChange(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    if (!isStrongPassword(next, user.username))
      return setMessage({ text: t('account.tooShort'), ok: false })
    if (next !== again) return setMessage({ text: t('account.mismatch'), ok: false })
    setBusy(true)
    setMessage(null)
    try {
      await api.changePassword(current, next)
      setCurrent('')
      setNext('')
      setAgain('')
      setMessage({ text: t('account.changed'), ok: true })
    } catch (e) {
      const text =
        e instanceof NetworkError
          ? t('signin.needsInternet')
          : e instanceof ApiError && e.code === 'locked'
            ? t('signin.locked')
            : e instanceof ApiError && e.code === 'invalid_credentials'
              ? t('account.wrongCurrent')
              : e instanceof ApiError && e.code === 'invalid_request'
                ? e.message
                : t('account.failed')
      setMessage({ text, ok: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <h2>{t('account.title')}</h2>
      <dl className="setting-rows">
        <div className="setting-row">
          <dt>{t('account.name')}</dt>
          <dd>
            <span className="avatar" aria-hidden="true">
              {user.displayName.slice(0, 1).toUpperCase()}
            </span>
            {user.displayName}
          </dd>
        </div>
        <div className="setting-row">
          <dt>{t('account.username')}</dt>
          <dd>{user.username}</dd>
        </div>
        <div className="setting-row">
          <dt>{t('account.role')}</dt>
          <dd>{t(user.role === 'owner' ? 'role.owner' : 'role.cashier')}</dd>
        </div>
        <div className="setting-row">
          <dt>{t('account.device')}</dt>
          <dd>{`${deviceName} (${deviceCode})`}</dd>
        </div>
      </dl>

      <h3>{t('account.passwordTitle')}</h3>
      <form className="form-grid" onSubmit={(e) => void onChange(e)}>
        <PasswordInput
          label={t('account.current')}
          value={current}
          onChange={setCurrent}
          autoComplete="current-password"
        />
        <PasswordInput
          label={t('account.new')}
          value={next}
          onChange={setNext}
          autoComplete="new-password"
          describedBy="account-rules"
        />
        <PasswordRules id="account-rules" password={next} username={user.username} />
        <PasswordInput
          label={t('account.confirmNew')}
          value={again}
          onChange={setAgain}
          autoComplete="new-password"
        />
        <MatchHint password={next} again={again} />
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={message.ok ? '' : 'error'}>
            {message.text}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {t('account.change')}
        </button>
      </form>

      <div className="setting-row">
        <p>{t('account.signOutNote')}</p>
        <button type="button" onClick={onSignOut}>
          {t('account.signOut')}
        </button>
      </div>
    </section>
  )
}
