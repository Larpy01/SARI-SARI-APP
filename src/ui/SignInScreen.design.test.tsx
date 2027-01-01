import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SignedOutState } from '../session/context'
import { t } from '../i18n/t'
import SignInScreen from './SignInScreen'

const session = (signIn: SignedOutState['signIn']): SignedOutState => ({
  status: 'signedOut',
  needsSetup: false,
  offline: false,
  retry() {},
  signIn,
  setup: async () => {},
})

it('shows and hides the password with the eye button', async () => {
  render(<SignInScreen session={session(async () => {})} />)
  const field = screen.getByLabelText(t('signin.password'))
  expect(field).toHaveAttribute('type', 'password')
  await userEvent.click(screen.getByRole('button', { name: t('password.show') }))
  expect(field).toHaveAttribute('type', 'text')
  await userEvent.click(screen.getByRole('button', { name: t('password.hide') }))
  expect(field).toHaveAttribute('type', 'password')
})

const signInAs = async (name: string) => {
  await userEvent.type(screen.getByLabelText(t('signin.username')), name)
  await userEvent.type(screen.getByLabelText(t('signin.password')), 'x')
  await userEvent.click(screen.getByRole('button', { name: t('signin.button') }))
}
const usernameField = () => screen.getByLabelText(t('signin.username'))
const rememberBox = () => screen.getByRole('checkbox', { name: t('signin.remember') })

describe('Remember me', () => {
  beforeEach(() => localStorage.clear())

  it('fills in the username next time', async () => {
    const first = render(<SignInScreen session={session(async () => {})} />)
    expect(rememberBox()).toBeChecked()
    await signInAs('maria')
    first.unmount()
    render(<SignInScreen session={session(async () => {})} />)
    expect(usernameField()).toHaveValue('maria')
  })

  it('forgets the username when unticked', async () => {
    localStorage.setItem('sarisari.username', 'maria')
    const first = render(<SignInScreen session={session(async () => {})} />)
    await userEvent.click(rememberBox())
    await userEvent.clear(usernameField())
    await signInAs('maria')
    first.unmount()
    render(<SignInScreen session={session(async () => {})} />)
    expect(usernameField()).toHaveValue('')
  })

  it('does not keep a username that failed to sign in', async () => {
    const first = render(
      <SignInScreen
        session={session(async () => {
          throw new Error('no')
        })}
      />,
    )
    await signInAs('typo')
    first.unmount()
    render(<SignInScreen session={session(async () => {})} />)
    expect(usernameField()).toHaveValue('')
  })
})
