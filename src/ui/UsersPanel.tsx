import { useCallback, useEffect, useState } from 'react'
import type { ApiClient } from '../api/client'
import type { UserSummary } from '../api/types'
import { t } from '../i18n/t'
import { apiMessage } from './apiMessage'

interface Message {
  text: string
  ok: boolean
}

export default function UsersPanel({
  api,
  currentUserId,
}: {
  api: ApiClient
  currentUserId: string
}) {
  const [users, setUsers] = useState<UserSummary[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [message, setMessage] = useState<Message | null>(null)
  const [busy, setBusy] = useState(false)

  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [resetting, setResetting] = useState<{ userId: string; password: string } | null>(null)

  // Bumping this number makes the effect below load the list again.
  const [reloadTick, setReloadTick] = useState(0)
  const refresh = useCallback(() => setReloadTick((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const list = await api.listUsers()
        if (cancelled) return
        setUsers(list)
        setLoadError('')
      } catch (error) {
        if (!cancelled) setLoadError(apiMessage(error, {}, t('users.loadFailed')))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [api, reloadTick])

  async function run(action: () => Promise<Message | void>, byCode: Record<string, string> = {}) {
    if (busy) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await action()
      if (result) setMessage(result)
      refresh()
    } catch (error) {
      setMessage({ text: apiMessage(error, byCode), ok: false })
    } finally {
      setBusy(false)
    }
  }

  const tooShort = (): Message => ({ text: t('users.passwordTooShort'), ok: false })

  function onAdd(event: React.FormEvent) {
    event.preventDefault()
    if (password.length < 8) return setMessage(tooShort())
    void run(
      async () => {
        const created = await api.createCashier({
          username: username.trim(),
          displayName: displayName.trim(),
          password,
        })
        setDisplayName('')
        setUsername('')
        setPassword('')
        return { text: t('users.added', { name: created.displayName }), ok: true }
      },
      { conflict: t('users.usernameTaken') },
    )
  }

  function onReset(user: UserSummary) {
    if (!resetting || resetting.userId !== user.id) return
    if (resetting.password.length < 8) return setMessage(tooShort())
    void run(async () => {
      await api.resetPassword(user.id, resetting.password)
      setResetting(null)
      return { text: t('users.resetDone', { name: user.displayName }), ok: true }
    })
  }

  function onToggle(user: UserSummary) {
    void run(() => api.setActive(user.id, !user.active), { conflict: t('users.lastOwner') })
  }

  return (
    <section className="panel">
      <h2>{t('users.title')}</h2>
      {users === null && !loadError && <p>{t('users.loading')}</p>}
      {loadError && (
        <p role="alert" className="error">
          {loadError}
        </p>
      )}
      <ul className="list">
        {users?.map((user) => (
          <li key={user.id} style={{ flexWrap: 'wrap' }}>
            <span className="grow">
              <span>{user.displayName}</span> <small>{user.username}</small>
            </span>
            <span className="badge">
              {t(user.role === 'owner' ? 'role.owner' : 'role.cashier')}
            </span>
            {!user.active && <span className="badge warn">{t('users.deactivated')}</span>}
            <button
              type="button"
              disabled={busy}
              onClick={() => setResetting({ userId: user.id, password: '' })}
            >
              {t('users.reset')}
            </button>
            {user.id !== currentUserId && (
              <button type="button" disabled={busy} onClick={() => onToggle(user)}>
                {t(user.active ? 'users.deactivate' : 'users.reactivate')}
              </button>
            )}
            {resetting?.userId === user.id && (
              <div className="form-grid" style={{ width: '100%' }}>
                <label>
                  {t('users.newPasswordFor', { username: user.username })}
                  <input
                    type="password"
                    value={resetting.password}
                    onChange={(e) => setResetting({ userId: user.id, password: e.target.value })}
                    autoComplete="new-password"
                  />
                </label>
                <div>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => onReset(user)}
                  >
                    {t('users.saveReset')}
                  </button>{' '}
                  <button type="button" onClick={() => setResetting(null)}>
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      <h3>{t('users.add')}</h3>
      <form className="form-grid" onSubmit={onAdd}>
        <label>
          {t('users.name')}
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </label>
        <label>
          {t('users.username')}
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <label>
          {t('users.password')}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        <button type="submit" className="primary" disabled={busy}>
          {t('users.addButton')}
        </button>
      </form>
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={message.ok ? '' : 'error'}>
          {message.text}
        </p>
      )}
    </section>
  )
}
