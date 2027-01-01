import { checkPassword } from '../domain/passwordRules'
import { t } from '../i18n/t'

/** The rules under a new password field, ticked off as the person types. */
export default function PasswordRules({
  id,
  password,
  username,
}: {
  id: string
  password: string
  username?: string
}) {
  if (!password) return null
  return (
    <ul className="rules" id={id} aria-live="polite">
      {checkPassword(password, username).map((rule) => (
        <li key={rule.id} data-testid={`rule-${rule.id}`} data-ok={rule.ok}>
          <span aria-hidden="true">{rule.ok ? '✓' : '○'}</span>
          {t(`password.rule.${rule.id}`)}
          <span className="visually-hidden">
            {' '}
            {t(rule.ok ? 'password.met' : 'password.notMet')}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function MatchHint({ password, again }: { password: string; again: string }) {
  if (!again) return null
  const ok = password === again
  return (
    <p className={ok ? 'match success' : 'match error'} aria-live="polite">
      {t(ok ? 'password.match' : 'password.noMatch')}
    </p>
  )
}
