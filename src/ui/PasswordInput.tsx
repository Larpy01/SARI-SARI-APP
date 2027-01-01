import { useId, useState, type ReactNode } from 'react'
import { t } from '../i18n/t'
import NavIcon from './NavIcon'

/** A password field with an eye button inside it to show what was typed. */
export default function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
  describedBy,
}: {
  label: ReactNode
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  describedBy?: string
}) {
  const id = useId()
  const [shown, setShown] = useState(false)
  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-box">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="eye"
          aria-label={t(shown ? 'password.hide' : 'password.show')}
          aria-controls={id}
          onClick={() => setShown(!shown)}
        >
          <NavIcon name={shown ? 'eyeOff' : 'eye'} />
        </button>
      </div>
    </div>
  )
}
