import { useState } from 'react'
import { ApiError, NetworkError } from '../api/client'
import type { SignedOutState } from '../session/context'
import { t } from '../i18n/t'

function messageFor(error: unknown): string {
  if (error instanceof NetworkError) return t('signin.needsInternet')
  if (error instanceof ApiError) {
    if (error.code === 'invalid_credentials') return t('signin.invalid')
    if (error.code === 'locked') return t('signin.locked')
    if (error.code === 'device_revoked') return t('signin.deviceRevoked')
  }
  return t('signin.failed')
}

export default function SignInScreen({ session }: { session: SignedOutState }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (session.offline) {
    return (
      <section className="screen">
        <h2>{t('signin.title')}</h2>
        <p role="alert" className="error">
          {t('signin.needsInternet')}
        </p>
        <button type="button" className="primary" onClick={session.retry}>
          {t('signin.retry')}
        </button>
      </section>
    )
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await session.signIn(username.trim(), password)
    } catch (e) {
      setError(messageFor(e))
      setBusy(false)
    }
  }

  return (
    <section className="screen">
      <h2>{t('signin.title')}</h2>
      <form className="form-grid" onSubmit={(e) => void onSubmit(e)}>
        <label>
          {t('signin.username')}
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <label>
          {t('signin.password')}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {t('signin.button')}
        </button>
      </form>
    </section>
  )
}
