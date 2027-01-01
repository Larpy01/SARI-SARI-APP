import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SignedOutState } from '../session/context'
import { t } from '../i18n/t'
import SetupScreen from './SetupScreen'
import SignInScreen from './SignInScreen'

const session: SignedOutState = {
  status: 'signedOut',
  needsSetup: true,
  offline: false,
  retry() {},
  signIn: async () => {},
  setup: async () => {},
}
const rule = (id: string) => screen.getByTestId(`rule-${id}`)

it('checks each rule while the password is typed, before anything is sent', async () => {
  const user = userEvent.setup()
  const setup = vi.fn(async () => {})
  render(<SetupScreen session={{ ...session, setup }} />)
  expect(screen.queryByTestId('rule-length')).not.toBeInTheDocument()
  const field = screen.getByLabelText(t('setup.password'))
  await user.type(field, 'mangga')
  expect(rule('upper')).toHaveAttribute('data-ok', 'false')
  await user.type(field, 'X-20')
  for (const id of ['length', 'upper', 'number', 'symbol', 'uncommon'])
    expect(rule(id)).toHaveAttribute('data-ok', 'true')
  await user.type(screen.getByLabelText(t('setup.confirm')), 'mang')
  expect(screen.getByText(t('password.noMatch'))).toBeInTheDocument()
  expect(setup).not.toHaveBeenCalled()
})

it('does not judge an existing password at sign-in', async () => {
  render(<SignInScreen session={{ ...session, needsSetup: false }} />)
  await userEvent.type(screen.getByLabelText(t('signin.password')), 'old')
  expect(screen.queryByTestId('rule-length')).not.toBeInTheDocument()
})
