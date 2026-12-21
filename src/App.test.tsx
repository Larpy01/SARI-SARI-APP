import { render, screen } from '@testing-library/react'
import App from './App'
import { openStoreDb } from './db/schema'
import { t } from './i18n/t'

const openTestDb = () => openStoreDb('app-test')
const cannotOpen = () => {
  throw new Error('IndexedDB is blocked')
}

it('shows the app title and the main navigation', async () => {
  render(<App open={openTestDb} />)
  expect(screen.getByRole('heading', { name: 'Sari-Sari Store' })).toBeInTheDocument()
  expect(await screen.findByRole('navigation', { name: t('nav.label') })).toBeInTheDocument()
})

it('shows_error_when_db_cannot_open (review focus 4)', async () => {
  render(<App open={cannotOpen} />)
  expect(await screen.findByText(t('storage.cannotOpen'))).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Sari-Sari Store' })).toBeInTheDocument()
})
