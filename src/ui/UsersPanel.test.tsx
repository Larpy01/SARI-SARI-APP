import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, NetworkError, type ApiClient } from '../api/client'
import type { UserSummary } from '../api/types'
import { t } from '../i18n/t'
import { makeFakeApi } from '../test/fakeApi'
import UsersPanel from './UsersPanel'

const maria: UserSummary = {
  id: 'u-maria',
  username: 'maria',
  displayName: 'Maria Santos',
  role: 'owner',
  active: true,
  createdAt: '2026-12-22T00:00:00Z',
  lastLoginAt: null,
}
const ana: UserSummary = {
  ...maria,
  id: 'u-ana',
  username: 'ana',
  displayName: 'Ana Reyes',
  role: 'cashier',
}
const ben: UserSummary = {
  ...ana,
  id: 'u-ben',
  username: 'ben',
  displayName: 'Ben Cruz',
  active: false,
}

function renderPanel(overrides: Partial<ApiClient> = {}, users: UserSummary[] = [maria, ana, ben]) {
  const listUsers = vi.fn(async () => users)
  const api = makeFakeApi({ listUsers, ...overrides })
  render(<UsersPanel api={api} currentUserId="u-maria" />)
  return { api, listUsers }
}

const rowOf = async (name: string) => (await screen.findByText(name)).closest('li') as HTMLElement

describe('UsersPanel', () => {
  it('lists everyone with their role, and marks a deactivated user', async () => {
    renderPanel()
    const anaRow = await rowOf('Ana Reyes')
    expect(within(anaRow).getByText(t('role.cashier'))).toBeInTheDocument()
    const benRow = await rowOf('Ben Cruz')
    expect(within(benRow).getByText(t('users.deactivated'))).toBeInTheDocument()
    expect(within(benRow).getByRole('button', { name: t('users.reactivate') })).toBeInTheDocument()
  })

  it('says so when the list cannot be loaded', async () => {
    renderPanel({
      listUsers: async () => {
        throw new NetworkError()
      },
    })
    expect(await screen.findByText(t('signin.needsInternet'))).toBeInTheDocument()
  })

  it('adds a cashier, then shows the refreshed list', async () => {
    const createCashier = vi.fn(async () => ({
      ...ana,
      id: 'u-new',
      username: 'cora',
      displayName: 'Cora Lim',
    }))
    const listUsers = vi
      .fn()
      .mockResolvedValueOnce([maria])
      .mockResolvedValueOnce([
        maria,
        { ...ana, id: 'u-new', username: 'cora', displayName: 'Cora Lim' },
      ])
    const user = userEvent.setup()
    render(<UsersPanel api={makeFakeApi({ listUsers, createCashier })} currentUserId="u-maria" />)
    await screen.findByText('Maria Santos')
    await user.type(screen.getByLabelText(t('users.name')), '  Cora Lim ')
    await user.type(screen.getByLabelText(t('users.username')), 'cora')
    await user.type(screen.getByLabelText(t('users.password')), 'Cora-pass-123')
    await user.click(screen.getByRole('button', { name: t('users.addButton') }))
    expect(await screen.findByText('Cora Lim', { selector: 'span' })).toBeInTheDocument()
    expect(createCashier).toHaveBeenCalledWith({
      username: 'cora',
      displayName: 'Cora Lim',
      password: 'Cora-pass-123',
    })
    expect(screen.getByLabelText(t('users.name'))).toHaveValue('')
  })

  it('says when the username is taken, and checks the password length first', async () => {
    const createCashier = vi.fn(async () => {
      throw new ApiError(409, 'conflict', 'That username is already taken')
    })
    const user = userEvent.setup()
    renderPanel({ createCashier })
    await screen.findByText('Maria Santos')
    await user.type(screen.getByLabelText(t('users.name')), 'Ana Two')
    await user.type(screen.getByLabelText(t('users.username')), 'ana')
    await user.type(screen.getByLabelText(t('users.password')), 'short')
    await user.click(screen.getByRole('button', { name: t('users.addButton') }))
    expect(await screen.findByText(t('users.passwordTooShort'))).toBeInTheDocument()
    expect(createCashier).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText(t('users.password')))
    await user.type(screen.getByLabelText(t('users.password')), 'Long-enough-1')
    await user.click(screen.getByRole('button', { name: t('users.addButton') }))
    expect(await screen.findByText(t('users.usernameTaken'))).toBeInTheDocument()
  })

  it('resets a password only when it is 8 or more characters', async () => {
    const resetPassword = vi.fn(async () => {})
    const user = userEvent.setup()
    renderPanel({ resetPassword })
    const row = await rowOf('Ana Reyes')
    await user.click(within(row).getByRole('button', { name: t('users.reset') }))
    const box = screen.getByLabelText(t('users.newPasswordFor', { username: 'ana' }))
    await user.type(box, 'short')
    await user.click(screen.getByRole('button', { name: t('users.saveReset') }))
    expect(await screen.findByText(t('users.passwordTooShort'))).toBeInTheDocument()
    expect(resetPassword).not.toHaveBeenCalled()
    await user.clear(box)
    await user.type(box, 'Brand-new-pass-1')
    await user.click(screen.getByRole('button', { name: t('users.saveReset') }))
    expect(await screen.findByText(t('users.resetDone', { name: 'Ana Reyes' }))).toBeInTheDocument()
    expect(resetPassword).toHaveBeenCalledWith('u-ana', 'Brand-new-pass-1')
  })

  it('offers no Deactivate button on your own row (review focus 3)', async () => {
    renderPanel()
    const mine = await rowOf('Maria Santos')
    expect(
      within(mine).queryByRole('button', { name: t('users.deactivate') }),
    ).not.toBeInTheDocument()
    const anas = await rowOf('Ana Reyes')
    expect(within(anas).getByRole('button', { name: t('users.deactivate') })).toBeInTheDocument()
  })

  it('deactivates and reactivates, and explains a last-owner refusal', async () => {
    const setActive = vi.fn(async () => {})
    const user = userEvent.setup()
    const { listUsers } = renderPanel({ setActive })
    await user.click(
      within(await rowOf('Ana Reyes')).getByRole('button', { name: t('users.deactivate') }),
    )
    expect(setActive).toHaveBeenCalledWith('u-ana', false)
    await vi.waitFor(() => expect(listUsers).toHaveBeenCalledTimes(2))
    await user.click(
      within(await rowOf('Ben Cruz')).getByRole('button', { name: t('users.reactivate') }),
    )
    expect(setActive).toHaveBeenCalledWith('u-ben', true)

    setActive.mockRejectedValueOnce(
      new ApiError(409, 'conflict', 'There must be at least one active owner'),
    )
    await user.click(
      within(await rowOf('Ana Reyes')).getByRole('button', { name: t('users.deactivate') }),
    )
    expect(await screen.findByText(t('users.lastOwner'))).toBeInTheDocument()
  })
})
