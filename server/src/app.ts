import { can } from '../../src/domain/permissions'
import {
  authenticate,
  login,
  logout,
  needsSetup,
  setupFirstOwner,
  sha256Hex,
  type AuthUser,
} from './auth'
import type { Db } from './db'
import { listDevices, restoreDevice, revokeDevice } from './devices'
import { ApiError } from './errors'
import { errorResponse, json, readJson } from './http'
import { getPhoto, putPhoto } from './photos'
import { pullEvents, pushEvents } from './sync'
import { changeOwnPassword, createCashier, listUsers, resetPassword, setActive } from './users'
import {
  activeBody,
  changePasswordBody,
  createUserBody,
  loginBody,
  newPasswordBody,
  parseBody,
  photoBody,
  pushBody,
  setupBody,
  validateUuid,
} from './validation'

export interface Deps {
  db: Db
  setupCode: string
}

interface Caller {
  user: AuthUser
  deviceId: string
  tokenHash: string
  token: string
}

interface Context {
  request: Request
  deps: Deps
  params: Record<string, string>
  caller: Caller | null
}

type Handler = (ctx: Context) => Promise<Response>
type Access = 'public' | 'user' | 'owner'

interface Route {
  method: string
  pattern: RegExp
  keys: string[]
  access: Access
  handler: Handler
}

const routes: Route[] = []

function route(method: string, path: string, access: Access, handler: Handler): void {
  const keys: string[] = []
  const source = path.replace(/:(\w+)/g, (_, key: string) => {
    keys.push(key)
    return '([^/]+)'
  })
  routes.push({ method, pattern: new RegExp(`^${source}$`), keys, access, handler })
}

async function callerFrom(request: Request, db: Db): Promise<Caller> {
  const match = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')
  const auth = match ? await authenticate(db, match[1]) : null
  if (!match || !auth) throw new ApiError(401, 'unauthorized', 'Please sign in again')
  return { ...auth, token: match[1] }
}

const deviceOf = (body: { deviceId: string; deviceName: string }) => ({
  id: body.deviceId,
  name: body.deviceName,
})

// ---- sign-in ----
route('GET', '/api/health', 'public', async () => json({ ok: true }))

route('GET', '/api/auth/status', 'public', async ({ deps }) =>
  json({ needsSetup: await needsSetup(deps.db) }),
)

route('POST', '/api/auth/setup', 'public', async ({ request, deps }) => {
  const body = parseBody(setupBody, await readJson(request))
  const given = await sha256Hex(body.setupCode)
  const expected = await sha256Hex(deps.setupCode)
  if (deps.setupCode === '' || given !== expected) {
    throw new ApiError(403, 'invalid_setup_code', 'The setup code is wrong')
  }
  return json(await setupFirstOwner(deps.db, body, deviceOf(body)))
})

route('POST', '/api/auth/login', 'public', async ({ request, deps }) => {
  const body = parseBody(loginBody, await readJson(request))
  return json(await login(deps.db, body, deviceOf(body)))
})

route('POST', '/api/auth/logout', 'user', async ({ deps, caller }) => {
  await logout(deps.db, caller!.token)
  return json({ ok: true })
})

// ---- the signed-in person ----
route('GET', '/api/me', 'user', async ({ caller }) => json({ user: caller!.user }))

route('POST', '/api/me/password', 'user', async ({ request, deps, caller }) => {
  const body = parseBody(changePasswordBody, await readJson(request))
  await changeOwnPassword(
    deps.db,
    caller!.user.id,
    body.currentPassword,
    body.newPassword,
    caller!.tokenHash,
  )
  return json({ ok: true })
})

// ---- owner: users ----
route('GET', '/api/users', 'owner', async ({ deps }) => json({ users: await listUsers(deps.db) }))

route('POST', '/api/users', 'owner', async ({ request, deps }) => {
  const body = parseBody(createUserBody, await readJson(request))
  return json({ user: await createCashier(deps.db, body) }, 201)
})

route('POST', '/api/users/:id/password', 'owner', async ({ request, deps, params }) => {
  validateUuid(params.id)
  const body = parseBody(newPasswordBody, await readJson(request))
  await resetPassword(deps.db, params.id, body.newPassword)
  return json({ ok: true })
})

route('POST', '/api/users/:id/active', 'owner', async ({ request, deps, params, caller }) => {
  validateUuid(params.id)
  const body = parseBody(activeBody, await readJson(request))
  await setActive(deps.db, caller!.user.id, params.id, body.active)
  return json({ ok: true })
})

// ---- owner: devices ----
route('GET', '/api/devices', 'owner', async ({ deps }) =>
  json({ devices: await listDevices(deps.db) }),
)

route('POST', '/api/devices/:id/revoke', 'owner', async ({ deps, params }) => {
  await revokeDevice(deps.db, params.id)
  return json({ ok: true })
})

route('POST', '/api/devices/:id/restore', 'owner', async ({ deps, params }) => {
  await restoreDevice(deps.db, params.id)
  return json({ ok: true })
})

// ---- sync ----
route('POST', '/api/sync/push', 'user', async ({ request, deps, caller }) => {
  const body = parseBody(pushBody, await readJson(request, 120_000))
  return json(await pushEvents(deps.db, caller!, body))
})

route('GET', '/api/sync/pull', 'user', async ({ request, deps }) => {
  const query = new URL(request.url).searchParams
  const after = Number(query.get('after') ?? 0)
  const limit = Number(query.get('limit') ?? 100)
  return json(await pullEvents(deps.db, after, limit))
})

// ---- photos ----
route('PUT', '/api/photos/:id', 'user', async ({ request, deps, caller, params }) => {
  if (!can(caller!.user.role, 'product.add')) {
    throw new ApiError(403, 'forbidden', 'You cannot add photos')
  }
  const body = parseBody(photoBody, await readJson(request, 450_000))
  await putPhoto(deps.db, caller!.user.id, params.id, body.data)
  return json({ ok: true })
})

route('GET', '/api/photos/:id', 'user', async ({ deps, params }) => {
  const photo = await getPhoto(deps.db, params.id)
  if (!photo) throw new ApiError(404, 'not_found', 'No such photo')
  return json(photo)
})

export async function handleRequest(request: Request, deps: Deps): Promise<Response> {
  const url = new URL(request.url)
  try {
    // Anything outside /api that reaches the Worker has no static file behind it.
    if (!url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    for (const r of routes) {
      if (r.method !== request.method) continue
      const match = r.pattern.exec(url.pathname)
      if (!match) continue
      const params: Record<string, string> = {}
      r.keys.forEach((key, i) => (params[key] = decodeURIComponent(match[i + 1])))
      let caller: Caller | null = null
      if (r.access !== 'public') {
        caller = await callerFrom(request, deps.db)
        if (r.access === 'owner' && !can(caller.user.role, 'settings.manage')) {
          throw new ApiError(403, 'forbidden', 'Only the owner can do that')
        }
      }
      return await r.handler({ request, deps, params, caller })
    }
    throw new ApiError(404, 'not_found', 'No such route')
  } catch (error) {
    return errorResponse(error)
  }
}
