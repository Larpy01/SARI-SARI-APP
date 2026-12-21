import { useRegisterSW } from 'virtual:pwa-register/react'
import { t } from '../i18n/t'

/** Shows only when a new version is waiting. Nothing reloads until the owner taps Update. */
export default function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  if (!needRefresh) return null
  return (
    <p className="banner">
      {t('pwa.updateReady')}{' '}
      <button type="button" onClick={() => void updateServiceWorker(true)}>
        {t('pwa.update')}
      </button>
    </p>
  )
}
