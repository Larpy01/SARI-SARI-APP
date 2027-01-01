// The rules for a new password. The app shows them while typing and the server enforces them.
// Signing in never checks them, so an older password keeps working.

export const PASSWORD_MIN = 8

export type RuleId = 'length' | 'upper' | 'number' | 'symbol' | 'uncommon'

// Words people put a capital, a number and a symbol around to get past rules like these.
const COMMON_WORDS = new Set(
  `password passw0rd p@ssword p@ssw0rd qwerty iloveyou abc abcd sarisari kasari kasaristore
   tindahan admin welcome letmein mahalkita`.split(/\s+/),
)
const COMMON = new Set(
  `12345678 123456789 1234567890 11111111 00000000 87654321 qwertyuiop 1q2w3e4r`.split(' '),
)

/** True for the guesses an attacker tries first. Not a full breach list. */
export function isEasyToGuess(password: string, username?: string): boolean {
  const lower = password.toLowerCase()
  return (
    COMMON.has(lower) ||
    COMMON_WORDS.has(lower.replace(/[^a-z]+$/, '')) ||
    /^(.)\1*$/.test(password) ||
    lower === username?.trim().toLowerCase()
  )
}

export function checkPassword(password: string, username?: string): { id: RuleId; ok: boolean }[] {
  return [
    { id: 'length', ok: password.length >= PASSWORD_MIN },
    { id: 'upper', ok: /\p{Lu}/u.test(password) },
    { id: 'number', ok: /\p{N}/u.test(password) },
    { id: 'symbol', ok: /[^\p{L}\p{N}\s]/u.test(password) },
    { id: 'uncommon', ok: password !== '' && !isEasyToGuess(password, username) },
  ]
}

export const isStrongPassword = (password: string, username?: string): boolean =>
  checkPassword(password, username).every((r) => r.ok)
