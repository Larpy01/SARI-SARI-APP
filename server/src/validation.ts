import { z } from 'zod'
import {
  isEasyToGuess,
  isStrongPassword,
  PASSWORD_MIN,
} from '../../src/domain/passwordRules'
import { ApiError } from './errors'

// bcrypt only reads the first 72 bytes, so a longer password would be silently cut short.
const PASSWORD_MAX_BYTES = 72

export function validatePassword(
  password: unknown,
  username?: string,
): asserts password is string {
  const refuse = (message: string) => new ApiError(400, 'invalid_request', message)
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
    throw refuse(`Password must be at least ${PASSWORD_MIN} characters`)
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    throw refuse(`Password is too long. Use at most ${PASSWORD_MAX_BYTES} plain characters`)
  }
  if (isEasyToGuess(password, username)) {
    throw refuse('That password is too easy to guess. Choose another')
  }
  if (!isStrongPassword(password, username)) {
    throw refuse('Password needs an uppercase letter, a number and a symbol')
  }
}

export function validateUsername(username: unknown): asserts username is string {
  if (typeof username !== 'string' || !/^[a-z0-9][a-z0-9._-]{2,29}$/i.test(username)) {
    throw new ApiError(
      400,
      'invalid_request',
      'Username must be 3 to 30 characters: letters, digits, dot, dash or underscore',
    )
  }
}

export function validateDisplayName(name: unknown): asserts name is string {
  if (typeof name !== 'string' || name.trim().length < 1 || name.trim().length > 60) {
    throw new ApiError(400, 'invalid_request', 'Name must be 1 to 60 characters')
  }
}

// ---- request bodies ----

const text = (max: number) => z.string().min(1).max(max)

export const setupBody = z.object({
  setupCode: text(200),
  username: text(100),
  displayName: text(100),
  password: text(200),
  deviceId: text(100),
  deviceName: text(60),
})
export const loginBody = z.object({
  username: text(100),
  password: text(200),
  deviceId: text(100),
  deviceName: text(60),
})
export const changePasswordBody = z.object({ currentPassword: text(200), newPassword: text(200) })
export const createUserBody = z.object({
  username: text(100),
  displayName: text(100),
  password: text(200),
})
export const newPasswordBody = z.object({ newPassword: text(200) })
export const activeBody = z.object({ active: z.boolean() })
export const pushBody = z.object({ deviceTime: z.string().max(100), events: z.array(z.unknown()) })
export const photoBody = z.object({ data: z.string() })

export function parseBody<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (result.success) return result.data
  const issue = result.error.issues[0]
  const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''
  throw new ApiError(400, 'invalid_request', `${where}${issue.message}`)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function validateUuid(id: string): void {
  if (!UUID.test(id)) throw new ApiError(400, 'invalid_request', 'That id is not valid')
}
