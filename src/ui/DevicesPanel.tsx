import { useCallback, useEffect, useState } from 'react'
import type { ApiClient } from '../api/client'
import type { DeviceSummary } from '../api/types'
import { t } from '../i18n/t'
import { apiMessage } from './apiMessage'
import Skeleton from './Skeleton'

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })

export default function DevicesPanel({
  api,
  thisDeviceId,
}: {
  api: ApiClient
  thisDeviceId: string
}) {
  const [devices, setDevices] = useState<DeviceSummary[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const [reloadTick, setReloadTick] = useState(0)
  const refresh = useCallback(() => setReloadTick((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const list = await api.listDevices()
        if (cancelled) return
        setDevices(list)
        setError('')
      } catch (e) {
        if (!cancelled) setError(apiMessage(e, {}, t('devices.loadFailed')))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [api, reloadTick])

  async function change(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await action()
      refresh()
    } catch (e) {
      setError(apiMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel">
      <h2>{t('devices.title')}</h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!devices && !error && <Skeleton />}
      <ul className="list">
        {devices?.map((device) => (
          <li key={device.id}>
            <span className="grow">
              <span>{device.name}</span>
              <br />
              {device.lastSeen === null ? (
                <small>{t('devices.never')}</small>
              ) : (
                <>
                  {device.lastUser && (
                    <small>
                      {t('devices.lastUser', { name: device.lastUser })}
                      <br />
                    </small>
                  )}
                  <small>{t('devices.lastSeen', { when: when(device.lastSeen) })}</small>
                </>
              )}
            </span>
            {device.id === thisDeviceId && <span className="badge">{t('devices.thisDevice')}</span>}
            {device.revoked && <span className="badge warn">{t('devices.blocked')}</span>}
            {device.revoked ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void change(() => api.restoreDevice(device.id))}
              >
                {t('devices.allow')}
              </button>
            ) : (
              device.id !== thisDeviceId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void change(() => api.revokeDevice(device.id))}
                >
                  {t('devices.block')}
                </button>
              )
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
