import { useState } from 'react'
import { ApiError, NetworkError } from '../api/client'
import type { SignedOutState } from '../session/context'
import { t } from '../i18n/t'

function messageFor(error: unknown): string {
  if (error instanceof NetworkError) return t('signin.needsInternet')
  if (error instanceof ApiError) {
    if (error.code === 'invalid_setup_code') return t('setup.invalidCode')
    if (error.code === 'conflict') return t('setup.alreadyDone')
    if (error.code === 'invalid_request') return error.message
  }
  return t('setup.failed')
}

export default function SetupScreen({ session }: { session: SignedOutState }) {
  const [setupCode, setSetupCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    if (password !== confirm) return setError(t('setup.mismatch'))
    setBusy(true)
    setError('')
    try {
      await session.setup({
        setupCode: setupCode.trim(),
        displayName: displayName.trim(),
        username: username.trim(),
        password,
      })
    } catch (e) {
      setError(messageFor(e))
      setBusy(false)
    }
  }

  return (
    <section className="screen">
      <h2>{t('setup.title')}</h2>
      <p>{t('setup.intro')}</p>
      <form className="form-grid" onSubmit={(e) => void onSubmit(e)}>
        <label>
          {t('setup.code')}
          <input
            value={setupCode}
            onChange={(e) => setSetupCode(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <label>
          {t('setup.name')}
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            autoComplete="name"
          />
        </label>
        <label>
          {t('setup.username')}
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
          {t('setup.password')}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        <label>
          {t('setup.confirm')}
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {t('setup.button')}
        </button>
      </form>
    </section>
  )
}
