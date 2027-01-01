import { t } from '../i18n/t'

export function lastSynced(at: string | null | undefined): string {
  if (!at) return t('sync.lastNever')
  const then = new Date(at)
  const today = then.toDateString() === new Date().toDateString()
  return t('sync.lastAt', {
    when: then.toLocaleString(
      'en-PH',
      today ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' },
    ),
  })
}
