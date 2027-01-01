import { t } from '../i18n/t'

/** Grey placeholders in the shape of what is coming. They appear only if the wait is noticeable. */
export default function Skeleton({ shape = 'list' }: { shape?: 'list' | 'tiles' }) {
  return (
    <div className={`skeleton ${shape}`} role="status" aria-label={t('session.loading')}>
      {Array.from({ length: shape === 'tiles' ? 8 : 4 }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  )
}
