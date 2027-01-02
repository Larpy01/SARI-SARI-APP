import { useEffect, useState } from 'react'
import type { Ctx } from '../commands'
import { guessDeviceName } from '../api/deviceName'
import { ensureDevice } from '../db/eventStore'
import { can } from '../domain/permissions'
import { t } from '../i18n/t'
import { useApi, useSession } from '../session/context'
import AccountPanel from './AccountPanel'
import AppearancePanel from './AppearancePanel'
import DevicesPanel from './DevicesPanel'
import MoneySettings from './MoneySettings'
import NavIcon from './NavIcon'
import SyncPanel from './SyncPanel'
import UsersPanel from './UsersPanel'

export type SettingsSection = 'account' | 'money' | 'appearance' | 'sync' | 'users' | 'devices'

export default function SettingsScreen({
  ctx,
  initialSection = 'account',
  onClose,
}: {
  ctx: Ctx
  initialSection?: SettingsSection
  onClose?: () => void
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
  // Grouped as in the side list, with a line between the groups.
  const groups = [
    [
      { id: 'account', label: 'account.title', icon: 'account' },
      { id: 'appearance', label: 'settings.appearance', icon: 'sun' },
    ],
    [
      { id: 'money', label: 'nav.groupMoney', icon: 'cash' },
      { id: 'sync', label: 'sync.title', icon: 'sync' },
    ],
    [
      { id: 'users', label: 'users.title', icon: 'users' },
      { id: 'devices', label: 'devices.title', icon: 'devices' },
    ],
  ] as const
  // Money, Users and Devices are for the owner.
  const forAll: SettingsSection[] = ['account', 'appearance', 'sync']

  return (
    <section className="screen settings">
      <div className="settings-card">
        <div className="settings-bar">
          <h2>{t('nav.settings')}</h2>
          {onClose && (
            <button type="button" aria-label={t('settings.close')} onClick={onClose}>
              <NavIcon name="close" />
            </button>
          )}
        </div>
        <div className="settings-nav" role="group" aria-label={t('settings.sections')}>
          {groups.map((group) => (
            <div key={group[0].id}>
              {group
                .filter(({ id }) => owner || forAll.includes(id))
                .map(({ id, label, icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={section === id}
                    onClick={() => setSection(id)}
                  >
                    <NavIcon name={icon} />
                    {t(label)}
                  </button>
                ))}
            </div>
          ))}
        </div>
        <div className="settings-content">
          {section === 'account' && (
            <AccountPanel
              user={session.user}
              deviceName={guessDeviceName(navigator.userAgent, navigator.maxTouchPoints)}
              deviceCode={device.deviceCode}
              api={api}
              onSignOut={() => void session.signOut()}
            />
          )}
          {section === 'appearance' && <AppearancePanel />}
          {owner && section === 'money' && <MoneySettings ctx={ctx} />}
          {section === 'sync' && <SyncPanel db={ctx.db} user={ctx.user} />}
          {owner && section === 'users' && <UsersPanel api={api} currentUserId={session.user.id} />}
          {owner && section === 'devices' && (
            <DevicesPanel api={api} thisDeviceId={device.deviceId} />
          )}
        </div>
      </div>
    </section>
  )
}
