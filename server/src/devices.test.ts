import { createTestDb } from '../test/pgliteDb'
import { authenticate, login, setupFirstOwner, type DeviceInfo } from './auth'
import type { Db } from './db'
import { ApiError } from './errors'
import { listDevices, restoreDevice, revokeDevice } from './devices'

let db: Db
let close: () => Promise<void>
let reset: () => Promise<void>

beforeAll(async () => {
  ;({ db, close, reset } = await createTestDb())
})
afterAll(() => close())
beforeEach(() => reset())

const phone: DeviceInfo = { id: 'dev-phone', name: 'iPhone' }
const ipad: DeviceInfo = { id: 'dev-ipad', name: 'iPad' }
const creds = { username: 'maria', password: 'Maria-pass-1' }

beforeEach(async () => {
  await setupFirstOwner(db, { ...creds, displayName: 'Maria Santos' }, phone)
})

describe('devices', () => {
  it('lists each device with its last user', async () => {
    await login(db, creds, ipad)
    const devices = await listDevices(db)
    expect(devices.map((d) => d.name).sort()).toEqual(['iPad', 'iPhone'])
    expect(devices.find((d) => d.id === 'dev-ipad')).toMatchObject({
      revoked: false,
      lastUser: 'Maria Santos',
    })
    expect(devices[0].firstSeen).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('revoking one device ends its sessions and no one else’s (review focus 5)', async () => {
    const onPad = await login(db, creds, ipad)
    const onPhone = await login(db, creds, phone)
    await revokeDevice(db, 'dev-ipad')
    expect(await authenticate(db, onPad.token)).toBeNull()
    expect(await authenticate(db, onPhone.token)).not.toBeNull()
    expect((await listDevices(db)).find((d) => d.id === 'dev-ipad')?.revoked).toBe(true)
  })

  it('refuses sign-in from a revoked device until it is restored', async () => {
    await login(db, creds, ipad)
    await revokeDevice(db, 'dev-ipad')
    await expect(login(db, creds, ipad)).rejects.toMatchObject({ code: 'device_revoked' })
    await restoreDevice(db, 'dev-ipad')
    await login(db, creds, ipad)
  })

  it('answers 404 for a device that does not exist', async () => {
    await expect(revokeDevice(db, 'nope')).rejects.toBeInstanceOf(ApiError)
    await expect(restoreDevice(db, 'nope')).rejects.toMatchObject({ status: 404 })
  })
})
