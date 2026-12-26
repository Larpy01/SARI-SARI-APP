import { ApiError } from './errors'

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

/** Turns a thrown error into a response. Unexpected errors are logged here and never shown to the caller. */
export function errorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    return json({ error: { code: error.code, message: error.message } }, error.status)
  }
  console.error('Unexpected error', error)
  return json({ error: { code: 'server_error', message: 'Something went wrong' } }, 500)
}

const MAX_BODY_CHARS = 10_000

/** Reads a small JSON body. Refuses anything big, so a huge request cannot eat the Worker's CPU. */
export async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY_CHARS) throw new ApiError(413, 'too_large', 'The request is too large')
  const text = await request.text()
  if (text.length > MAX_BODY_CHARS) throw new ApiError(413, 'too_large', 'The request is too large')
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError(400, 'invalid_request', 'The request body must be valid JSON')
  }
}
