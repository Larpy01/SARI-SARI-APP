import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, NetworkError, type ApiClient } from '../api/client'
import { t } from '../i18n/t'
import { makeFakeApi, ownerSession } from '../test/fakeApi'
import AccountPanel from './AccountPanel'

const user = ownerSession.user

function renderPanel(api: ApiClient = makeFakeApi(), onSignOut = vi.fn()) {
  render(
    <AccountPanel
      user={user}
      deviceName="iPhone"
      deviceCode="5B5F"
      api={api}
      onSignOut={onSignOut}
    />,
  )
  return { onSignOut }
}

async function fill(
  u: ReturnType<typeof userEvent.setup>,
  current: string,
  next: string,
  again = next,
) {
  await u.type(screen.getByLabelText(t('account.current')), current)
  await u.type(screen.getByLabelText(t('account.new')), next)
  await u.type(screen.getByLabelText(t('account.confirmNew')), again)
  await u.click(screen.getByRole('button', { name: t('account.change') }))
}

describe('AccountPanel', () => {
  it('shows who is signed in and which device this is', () => {
    renderPanel()
    expect(screen.getByText('Maria Santos')).toBeInTheDocument()
    expect(screen.getByText('maria')).toBeInTheDocument()
    expect(screen.getByText(t('role.owner'))).toBeInTheDocument()
    expect(screen.getByText('iPhone (5B5F)')).toBeInTheDocument()
  })

  it('refuses a short new password without calling the server', async () => {
    const changePassword = vi.fn(async () => {})
    renderPanel(makeFakeApi({ changePassword }))
    await fill(userEvent.setup(), 'Maria-pass-1', 'short')
    expect(await screen.findByText(t('account.tooShort'))).toBeInTheDocument()
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('refuses two different new passwords without calling the server', async () => {
    const changePassword = vi.fn(async () => {})
    renderPanel(makeFakeApi({ changePassword }))
    await fill(userEvent.setup(), 'Maria-pass-1', 'Another-pass-1', 'another-pass-2')
    expect(await screen.findByText(t('account.mismatch'))).toBeInTheDocument()
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('says when the current password is wrong', async () => {
    const changePassword = vi.fn(async () => {
      throw new ApiError(401, 'invalid_credentials', 'The current password is wrong')
    })
    renderPanel(makeFakeApi({ changePassword }))
    await fill(userEvent.setup(), 'wrong-current', 'Another-pass-1')
    expect(await screen.findByText(t('account.wrongCurrent'))).toBeInTheDocument()
  })

  it('changes the password, confirms, and empties the boxes', async () => {
    const changePassword = vi.fn(async () => {})
    renderPanel(makeFakeApi({ changePassword }))
    await fill(userEvent.setup(), 'Maria-pass-1', 'Another-pass-1')
    expect(await screen.findByText(t('account.changed'))).toBeInTheDocument()
    expect(changePassword).toHaveBeenCalledWith('Maria-pass-1', 'Another-pass-1')
    expect(screen.getByLabelText(t('account.current'))).toHaveValue('')
  })

  it('says when there is no internet', async () => {
    const changePassword = vi.fn(async () => {
      throw new NetworkError()
    })
    renderPanel(makeFakeApi({ changePassword }))
    await fill(userEvent.setup(), 'Maria-pass-1', 'Another-pass-1')
    expect(await screen.findByText(t('signin.needsInternet'))).toBeInTheDocument()
  })

  it('signs out when asked', async () => {
    const { onSignOut } = renderPanel()
    await userEvent.setup().click(screen.getByRole('button', { name: t('account.signOut') }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })
})
