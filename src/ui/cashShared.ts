import { useState } from 'react'
import { t } from '../i18n/t'

/** Runs a save once at a time, and says when it did not work. */
export function useSave() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function save(work: () => Promise<void>): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    setError('')
    setDone(false)
    try {
      await work()
      setDone(true)
      return true
    } catch {
      setError(t('cash.failed'))
      return false
    } finally {
      setBusy(false)
    }
  }
  function fail(message: string) {
    setDone(false)
    setError(message)
  }
  /** For a form's onChange: a "saved" line must not sit above the next, unsaved entry. */
  const edited = () => setDone(false)
  return { busy, error, done, edited, fail, save }
}
