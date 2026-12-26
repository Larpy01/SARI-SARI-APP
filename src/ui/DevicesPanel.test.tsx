import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ApiClient } from '../api/client'
import type { DeviceSummary } from '../api/types'
import { t } from '../i18n/t'
import { makeFakeApi } from '../test/fakeApi'
import DevicesPanel from './DevicesPanel'

const phone: DeviceSummary = {
  id: 'dev-phone',
  name: 'iPhone',
  revoked: false,
  firstSeen: '2026-12-22T01:00:00Z',
  lastSeen: '2026-12-22T05:00:00Z',
  lastUser: 'Maria Santos',
}
const ipad: DeviceSummary = { ...phone, id: 'dev-ipad', name: 'iPad', lastUser: 'Ana Reyes' }
const old: DeviceSummary = {
  ...phone,
  id: 'dev-old',
  name: 'Browser',
  revoked: true,
  lastSeen: null,
  lastUser: null,
}

function renderPanel(overrides: Partial<ApiClient> = {}) {
  const listDevices = vi.fn(async () => [phone, ipad, old])
  render(<DevicesPanel api={makeFakeApi({ listDevices, ...overrides })} thisDeviceId="dev-phone" />)
  return { listDevices }
}

const rowOf = async (name: string) => (await screen.findByText(name)).closest('li') as HTMLElement

describe('DevicesPanel', () => {
  it('lists devices, marking this one and the blocked one', async () => {
    renderPanel()
    const mine = await rowOf('iPhone')
    expect(within(mine).getByText(t('devices.thisDevice'))).toBeInTheDocument()
    expect(
      within(mine).getByText(t('devices.lastUser', { name: 'Maria Santos' })),
    ).toBeInTheDocument()
    const blocked = await rowOf('Browser')
    expect(within(blocked).getByText(t('devices.blocked'))).toBeInTheDocument()
    expect(within(blocked).getByText(t('devices.never'))).toBeInTheDocument()
  })

  it('blocks another device and refreshes the list', async () => {
    const revokeDevice = vi.fn(async () => {})
    const user = userEvent.setup()
    const { listDevices } = renderPanel({ revokeDevice })
    await user.click(within(await rowOf('iPad')).getByRole('button', { name: t('devices.block') }))
    expect(revokeDevice).toHaveBeenCalledWith('dev-ipad')
    await vi.waitFor(() => expect(listDevices).toHaveBeenCalledTimes(2))
  })

  it('never offers to block this device', async () => {
    renderPanel()
    const mine = await rowOf('iPhone')
    expect(within(mine).queryByRole('button', { name: t('devices.block') })).not.toBeInTheDocument()
  })

  it('allows a blocked device again', async () => {
    const restoreDevice = vi.fn(async () => {})
    const user = userEvent.setup()
    renderPanel({ restoreDevice })
    await user.click(
      within(await rowOf('Browser')).getByRole('button', { name: t('devices.allow') }),
    )
    expect(restoreDevice).toHaveBeenCalledWith('dev-old')
  })
})
