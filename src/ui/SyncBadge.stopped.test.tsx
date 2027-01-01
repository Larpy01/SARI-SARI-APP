import { render, screen } from '@testing-library/react'
import { openStoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import { SyncContext } from '../sync/context'
import SyncBadge from './SyncBadge'

it.each(['signed_out', 'needs_fresh'] as const)('says it is not syncing when %s', (status) => {
  const db = openStoreDb('test-' + newId())
  render(
    <SyncContext.Provider
      value={{
        running: false,
        outcome: { status, waitingForOthers: 0, clockSkewMs: null },
        lastSyncAt: null,
        syncNow() {},
      }}
    >
      <SyncBadge db={db} />
    </SyncContext.Provider>,
  )
  expect(screen.getByText(t('sync.stopped'))).toBeInTheDocument()
  db.close()
})
