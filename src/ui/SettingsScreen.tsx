import { useEffect, useState } from 'react'
import type { Ctx } from '../commands'
import { guessDeviceName } from '../api/deviceName'
import { ensureDevice } from '../db/eventStore'
import { can } from '../domain/permissions'
import { useApi, useSession } from '../session/context'
import AccountPanel from './AccountPanel'
import DevicesPanel from './DevicesPanel'
import UsersPanel from './UsersPanel'

export default function SettingsScreen({ ctx }: { ctx: Ctx }) {
  const session = useSession()
  const api = useApi()
  const [device, setDevice] = useState<{ deviceId: string; deviceCode: string } | null>(null)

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

  return (
    <section className="screen">
      <AccountPanel
        user={session.user}
        deviceName={guessDeviceName(navigator.userAgent, navigator.maxTouchPoints)}
        deviceCode={device.deviceCode}
        api={api}
        onSignOut={() => void session.signOut()}
      />
      {can(session.user.role, 'settings.manage') && (
        <>
          <UsersPanel api={api} currentUserId={session.user.id} />
          <DevicesPanel api={api} thisDeviceId={device.deviceId} />
        </>
      )}
    </section>
  )
}
