import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { buildBackup, startFresh } from '../db/maintenance'
import type { StoreDb } from '../db/schema'
import { t } from '../i18n/t'
import { useSync } from '../sync/context'

export default function MaintenancePanel({ db }: { db: StoreDb }) {
  const sync = useSync()
  const [saved, setSaved] = useState(false)
  const [word, setWord] = useState('')
  const [result, setResult] = useState<'done' | 'failed' | null>(null)
  const unsent = useLiveQuery(() => db.events.where('syncState').equals('pending').count(), [db])

  async function download() {
    try {
      const url = URL.createObjectURL(
        new Blob([await buildBackup(db)], { type: 'application/json' }),
      )
      const link = document.createElement('a')
      link.href = url
      link.download = `kasari-backup-${new Date().toISOString().slice(0, 10)}.json`
      link.click()
      // Some phones read the file a moment after the click.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setSaved(true)
      setResult(null)
    } catch {
      setResult('failed')
    }
  }

  async function reset() {
    try {
      await startFresh(db)
      setSaved(false)
      setWord('')
      setResult('done')
      sync?.syncNow()
    } catch {
      setResult('failed')
    }
  }

  return (
    <section className="panel form-grid">
      <h2>{t('maint.title')}</h2>
      <p>{t('maint.explain')}</p>
      {!!unsent && <p className="error">{t('maint.unsent', { n: unsent })}</p>}
      <button type="button" onClick={() => void download()}>
        {t('maint.download')}
      </button>
      <label>
        {t('maint.type')}
        <input value={word} autoComplete="off" onChange={(e) => setWord(e.target.value)} />
      </label>
      <button
        type="button"
        className="danger-button"
        // A sync that is still running could bring back half of what was just removed.
        disabled={!saved || word !== 'DELETE' || sync?.running}
        onClick={() => void reset()}
      >
        {t('maint.fresh')}
      </button>
      {result === 'done' && <p role="status">{t('maint.done')}</p>}
      {result === 'failed' && (
        <p role="alert" className="error">
          {t('maint.failed')}
        </p>
      )}
    </section>
  )
}
