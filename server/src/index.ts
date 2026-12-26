import { handleRequest } from './app'
import type { Db } from './db'
import { ApiError } from './errors'
import { errorResponse } from './http'
import { neonDb } from './neonDb'

/** What Cloudflare gives the Worker: two secrets and the static files of the app. */
export interface Env {
  DATABASE_URL: string
  SETUP_CODE: string
  ASSETS: Fetcher
}

export function createWorker(makeDb: (connectionString: string) => Db = neonDb) {
  return {
    async fetch(request: Request, env: Env): Promise<Response> {
      // Only /api/* is meant to reach this code. A path with no static file also lands here.
      if (!new URL(request.url).pathname.startsWith('/api/')) {
        return new Response('Not found', { status: 404 })
      }
      if (!env.DATABASE_URL || !env.SETUP_CODE) {
        return errorResponse(
          new ApiError(500, 'server_misconfigured', 'The server is missing its settings'),
        )
      }
      return handleRequest(request, { db: makeDb(env.DATABASE_URL), setupCode: env.SETUP_CODE })
    },
  }
}

export default createWorker()
