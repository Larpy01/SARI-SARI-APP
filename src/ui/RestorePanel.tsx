import { useState } from 'react'
import {
  planRestore,
  readBackup,
  restoreBackup,
  RestoreError,
  type Backup,
} from '../db/maintenance'
import type { StoreDb } from '../db/schema'
import { t, type LabelKey } from '../i18n/t'
import { useSync } from '../sync/context'

const problem = (error: unknown): LabelKey =>
  error instanceof RestoreError ? `restore.${error.problem}` : 'restore.failed'

export default function RestorePanel({ db }: { db: StoreDb }) {
  const sync = useSync()
  const [chosen, setChosen] = useState<{ backup: Backup; added: number; unsent: number } | null>(
    null,
  )
  const [error, setError] = useState<LabelKey | null>(null)
  const [done, setDone] = useState<number | null>(null)

  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0]
    // So the same file can be picked again.
    input.value = ''
    if (!file) return
    setChosen(null)
    setError(null)
    setDone(null)
    try {
      const backup = readBackup(await file.text())
      const { added, unsent } = await planRestore(db, backup)
      setChosen({ backup, added, unsent })
    } catch (e) {
      setError(problem(e))
    }
  }

  async function restore(backup: Backup) {
    setChosen(null)
    try {
      setDone((await restoreBackup(db, backup)).added)
      sync?.syncNow()
    } catch (e) {
      setError(problem(e))
    }
  }

  return (
    <section className="panel form-grid">
      <h2>{t('restore.title')}</h2>
      <p>{t('restore.explain')}</p>
      <label>
        {t('restore.file')}
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => void choose(e.target)}
        />
      </label>
      {chosen && (
        <>
          <p role="status">{t('restore.found', { added: chosen.added, unsent: chosen.unsent })}</p>
          <button
            type="button"
            className="primary"
            // A sync that is still running could change what was just counted.
            disabled={sync?.running}
            onClick={() => void restore(chosen.backup)}
          >
            {t('restore.button')}
          </button>
        </>
      )}
      {done !== null && <p role="status">{t('restore.done', { n: done })}</p>}
      {error && (
        <p role="alert" className="error">
          {t(error)}
        </p>
      )}
    </section>
  )
}
