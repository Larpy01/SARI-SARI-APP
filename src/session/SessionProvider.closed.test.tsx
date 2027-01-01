import { render, screen } from '@testing-library/react'
import { openStoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { makeFakeApi } from '../test/fakeApi'
import { useSession } from './context'
import { SessionProvider } from './SessionProvider'

function Probe() {
  return <p>status:{useSession().status}</p>
}

it('shows the sign-in screen when the saved sign-in cannot be read', async () => {
  const db = openStoreDb('test-' + newId())
  db.close()
  render(
    <SessionProvider db={db} api={makeFakeApi()} onTokenChange={() => {}}>
      <Probe />
    </SessionProvider>,
  )
  expect(await screen.findByText('status:signedOut')).toBeInTheDocument()
})
