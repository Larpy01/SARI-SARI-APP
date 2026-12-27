import { useState } from 'react'
import { today as currentDay } from '../domain/time'
import { t } from '../i18n/t'

const KEY = 'sarisari.storageWarningHidden'

function hiddenToday(today: string): boolean {
  try {
    return localStorage.getItem(KEY) === today
  } catch {
    return false
  }
}

/** The data-loss warning. It can be put away until the next business day. */
export default function StorageWarning() {
  const today = currentDay()
  const [hidden, setHidden] = useState(() => hiddenToday(today))
  if (hidden) return null
  return (
    <div className="banner storage-warning">
      <p>{t('storage.notPersistent')}</p>
      <button
        type="button"
        onClick={() => {
          try {
            localStorage.setItem(KEY, today)
          } catch {
            // Hidden until the app is reopened.
          }
          setHidden(true)
        }}
      >
        {t('banner.hide')}
      </button>
    </div>
  )
}
