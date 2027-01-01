import { t } from '../i18n/t'

export default function ShowPassword({
  shown,
  onChange,
}: {
  shown: boolean
  onChange: (shown: boolean) => void
}) {
  return (
    <label className="check">
      <input type="checkbox" checked={shown} onChange={(e) => onChange(e.target.checked)} />
      {t('password.show')}
    </label>
  )
}
