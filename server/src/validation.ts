import { z } from 'zod'
import { ApiError } from './errors'

const PASSWORD_MIN = 8
// bcrypt only reads the first 72 characters, so a longer password would be silently cut short.
const PASSWORD_MAX = 72

export function validatePassword(password: unknown): asserts password is string {
  if (
    typeof password !== 'string' ||
    password.length < PASSWORD_MIN ||
    password.length > PASSWORD_MAX
  ) {
    throw new ApiError(
      400,
      'invalid_request',
      `Password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`,
    )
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
