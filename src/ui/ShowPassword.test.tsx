import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { t } from '../i18n/t'
import SignInScreen from './SignInScreen'

it('can show the password being typed', async () => {
  render(
    <SignInScreen
      session={{
        status: 'signedOut',
        needsSetup: false,
        offline: false,
        retry() {},
        signIn: async () => {},
        setup: async () => {},
      }}
    />,
  )
  const field = screen.getByLabelText(t('signin.password'))
  expect(field).toHaveAttribute('type', 'password')
  await userEvent.click(screen.getByLabelText(t('password.show')))
  expect(field).toHaveAttribute('type', 'text')
})
