import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { openStoreDb, type StoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { SessionProvider } from '../session/SessionProvider'
import { saveSession } from '../session/store'
import { useSession } from '../session/context'
import { makeFakeApi, ownerSession } from '../test/fakeApi'
import { useSync } from './context'
import type { SyncOutcome } from './engine'
import { msToNextMark } from './schedule'
import SyncProvider from './SyncProvider'

let db: StoreDb
beforeEach(() => {
  db = openStoreDb('test-' + newId())
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(new Date('2026-12-31T10:03:00.000Z'))
})
afterEach(() => {
  // Unmount first, so nothing is still listening when the database closes.
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  db.close()
})

const done = (status: SyncOutcome['status'] = 'ok') =>
  vi.fn(async (): Promise<SyncOutcome> => ({ status, waitingForOthers: 0, clockSkewMs: 7 }))

function Probe() {
  const state = useSync()
  return (
    <>
      <p>status:{state?.outcome?.status ?? 'none'}</p>
      <p>session:{useSession().status}</p>
    </>
  )
}
async function renderWith(sync: ReturnType<typeof done>, signedIn = true) {
  if (signedIn) await saveSession(db, ownerSession)
  return render(
    <SessionProvider db={db} api={makeFakeApi()} onTokenChange={() => {}}>
      <SyncProvider db={db} sync={sync}>
        <Probe />
      </SyncProvider>
    </SessionProvider>,
  )
}
const pass = (minutes: number) => act(() => vi.advanceTimersByTimeAsync(minutes * 60_000))
const show = (state: DocumentVisibilityState) =>
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
const fire = async (target: Window | Document, name: string) => {
  await act(async () => {
    target.dispatchEvent(new Event(name))
    await vi.advanceTimersByTimeAsync(50)
  })
}

it('finds the next ten-minute mark', () => {
  expect(msToNextMark(Date.parse('2026-12-31T10:03:00.000Z'))).toBe(7 * 60_000)
  expect(msToNextMark(Date.parse('2026-12-31T10:10:00.000Z'))).toBe(10 * 60_000)
})

it('syncs on sign-in, at each mark and when the connection returns', async () => {
  const sync = done()
  await renderWith(sync)
  await screen.findByText('status:ok')
  expect(sync).toHaveBeenCalledTimes(1)
  await pass(6)
  expect(sync).toHaveBeenCalledTimes(1)
  await pass(2) // 10:11
  expect(sync).toHaveBeenCalledTimes(2)
  await pass(10) // 10:21
  expect(sync).toHaveBeenCalledTimes(3)
  await fire(window, 'online')
  expect(sync).toHaveBeenCalledTimes(4)
  await waitFor(async () => expect((await db.meta.get('clockSkewMs'))?.value).toBe(7))
  expect((await db.meta.get('lastSyncAt'))?.value).toBeDefined()
})

it('waits while hidden and syncs on return only if it has been a while', async () => {
  const sync = done()
  await renderWith(sync)
  await screen.findByText('status:ok')
  await fire(document, 'visibilitychange')
  expect(sync).toHaveBeenCalledTimes(1)
  const hidden = show('hidden')
  await pass(30)
  expect(sync).toHaveBeenCalledTimes(1)
  hidden.mockReturnValue('visible')
  await fire(document, 'visibilitychange')
  await waitFor(() => expect(sync).toHaveBeenCalledTimes(2))
})

it('shows offline and tries again at the next mark without recording a success', async () => {
  const sync = done('offline')
  await renderWith(sync)
  await screen.findByText('status:offline')
  expect(await db.meta.get('lastSyncAt')).toBeUndefined()
  await pass(8)
  expect(sync).toHaveBeenCalledTimes(2)
})

it('does nothing when signed out', async () => {
  const sync = done()
  await renderWith(sync, false)
  await screen.findByText('session:signedOut')
  await pass(30)
  await fire(window, 'online')
  expect(sync).not.toHaveBeenCalled()
})

it('stays quiet when the database closes while the app is still open', async () => {
  const sync = done()
  await renderWith(sync)
  await screen.findByText('status:ok')
  db.close()
  await fire(document, 'visibilitychange')
  await fire(window, 'online')
})
