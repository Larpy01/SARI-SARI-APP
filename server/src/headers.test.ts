import { readFileSync } from 'node:fs'
import { handleRequest } from './app'

it('sends security headers with the app files', () => {
  const headers = readFileSync('public/_headers', 'utf8')
  for (const wanted of [
    "Content-Security-Policy: default-src 'self'",
    "frame-ancestors 'none'",
    'X-Content-Type-Options: nosniff',
    'Referrer-Policy: no-referrer',
  ])
    expect(headers).toContain(wanted)
})

it('tells the browser not to guess the type of an API answer', async () => {
  const res = await handleRequest(new Request('https://x.example/api/health'), {
    db: undefined as never,
    setupCode: '',
  })
  expect(res.headers.get('x-content-type-options')).toBe('nosniff')
})
