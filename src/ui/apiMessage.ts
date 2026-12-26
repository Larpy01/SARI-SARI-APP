import { ApiError, NetworkError } from '../api/client'
import { t } from '../i18n/t'

/**
 * Words for an error from the server. `byCode` maps an error code to a message for this screen;
 * anything else says the request did not work, and no connection says so plainly.
 */
export function apiMessage(
  error: unknown,
  byCode: Record<string, string> = {},
  fallback: string = t('users.failed'),
): string {
  if (error instanceof NetworkError) return t('signin.needsInternet')
  if (error instanceof ApiError) {
    if (byCode[error.code]) return byCode[error.code]
    if (error.code === 'invalid_request') return error.message
  }
  return fallback
}
