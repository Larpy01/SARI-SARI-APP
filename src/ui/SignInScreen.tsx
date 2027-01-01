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
import AuthCard from './AuthCard'
import PasswordInput from './PasswordInput'

const NAME_KEY = 'sarisari.username'

// Only the name is kept. Staying signed in never depends on this, so a sale is never blocked offline.
function rememberedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

function rememberName(name: string | null): void {
  try {
    if (name) localStorage.setItem(NAME_KEY, name)
    else localStorage.removeItem(NAME_KEY)
  } catch {
    // The name just has to be typed next time.
  }
}

export default function SignInScreen({ session }: { session: SignedOutState }) {
  const [username, setUsername] = useState(rememberedName)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [remember, setRemember] = useState(true)

  if (session.offline) {
    return (
      <AuthCard title={t('signin.title')}>
        <p role="alert" className="error">
          {t('signin.needsInternet')}
        </p>
        <button type="button" className="primary" onClick={session.retry}>
          {t('signin.retry')}
        </button>
      </AuthCard>
    )
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await session.signIn(username.trim(), password)
      rememberName(remember ? username.trim() : null)
    } catch (e) {
      setError(messageFor(e))
      setBusy(false)
    }
  }

  return (
    <AuthCard title={t('signin.title')}>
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
        <PasswordInput
          label={t('signin.password')}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
        />
        <label className="check">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          {t('signin.remember')}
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
    </AuthCard>
  )
}
