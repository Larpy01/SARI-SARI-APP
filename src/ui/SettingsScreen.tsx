import { useEffect, useState } from 'react'
import type { Ctx } from '../commands'
import { guessDeviceName } from '../api/deviceName'
import { ensureDevice } from '../db/eventStore'
import { can } from '../domain/permissions'
import { t } from '../i18n/t'
import { useApi, useSession } from '../session/context'
import AccountPanel from './AccountPanel'
import DevicesPanel from './DevicesPanel'
import MoneySettings from './MoneySettings'
import SyncPanel from './SyncPanel'
import UsersPanel from './UsersPanel'

export type SettingsSection = 'account' | 'money' | 'sync' | 'users' | 'devices'

export default function SettingsScreen({
  ctx,
  initialSection = 'account',
}: {
  ctx: Ctx
  initialSection?: SettingsSection
}) {
  const session = useSession()
  const api = useApi()
  const [device, setDevice] = useState<{ deviceId: string; deviceCode: string } | null>(null)

  const [section, setSection] = useState<SettingsSection>(initialSection)

  useEffect(() => {
    let cancelled = false
    void ensureDevice(ctx.db).then((d) => {
      if (!cancelled) setDevice(d)
    })
    return () => {
      cancelled = true
    }
  }, [ctx.db])

  if (session.status !== 'signedIn' || !device) return null

  const owner = can(session.user.role, 'settings.manage')
  const sections = [
    { id: 'account', label: 'account.title' },
    { id: 'money', label: 'nav.groupMoney' },
    { id: 'sync', label: 'sync.title' },
    { id: 'users', label: 'users.title' },
    { id: 'devices', label: 'devices.title' },
  ] as const
  // Money, Users and Devices are for the owner.
  const open = sections.filter(({ id }) => owner || id === 'account' || id === 'sync')

  return (
    <section className="screen">
      <div className="segments" role="group" aria-label={t('settings.sections')}>
        {open.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={section === id ? 'primary' : ''}
            aria-pressed={section === id}
            onClick={() => setSection(id)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      {section === 'account' && (
        <AccountPanel
          user={session.user}
          deviceName={guessDeviceName(navigator.userAgent, navigator.maxTouchPoints)}
          deviceCode={device.deviceCode}
          api={api}
          onSignOut={() => void session.signOut()}
        />
      )}
      {owner && section === 'money' && <MoneySettings ctx={ctx} />}
      {section === 'sync' && <SyncPanel db={ctx.db} user={ctx.user} />}
      {owner && section === 'users' && <UsersPanel api={api} currentUserId={session.user.id} />}
      {owner && section === 'devices' && <DevicesPanel api={api} thisDeviceId={device.deviceId} />}
    </section>
  )
}
