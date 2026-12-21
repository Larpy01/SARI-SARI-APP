// Run after `npm run build`. Exits 1 with a clear message when the app would not install or work offline.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const dist = 'dist'
const problems = []

const manifestPath = join(dist, 'manifest.webmanifest')
if (!existsSync(manifestPath)) {
  problems.push('dist/manifest.webmanifest is missing')
} else {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (manifest.display !== 'standalone') problems.push('manifest display must be "standalone"')
  const sizes = (manifest.icons ?? []).map((i) => i.sizes)
  for (const size of ['192x192', '512x512']) {
    if (!sizes.includes(size)) problems.push(`manifest needs a ${size} icon`)
  }
  for (const icon of manifest.icons ?? []) {
    if (!existsSync(join(dist, icon.src)))
      problems.push(`icon file ${icon.src} is missing from dist`)
  }
}

const swPath = join(dist, 'sw.js')
if (!existsSync(swPath)) {
  problems.push('dist/sw.js (the service worker) is missing')
} else {
  const sw = readFileSync(swPath, 'utf8')
  const urls = [...sw.matchAll(/url:\s*"([^"]+)"/g)].map((m) => m[1])
  if (!urls.includes('index.html')) problems.push('the precache list does not include index.html')
  for (const url of urls) {
    if (!existsSync(join(dist, url))) problems.push(`precached file ${url} is missing from dist`)
  }
  console.log(`precache lists ${urls.length} files`)
}

if (!readFileSync(join(dist, 'index.html'), 'utf8').includes('apple-touch-icon')) {
  problems.push('index.html has no apple-touch-icon link')
}

if (problems.length > 0) {
  console.error('PWA check failed:\n- ' + problems.join('\n- '))
  process.exit(1)
}
console.log('PWA check passed')
