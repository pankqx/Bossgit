// Offline mode. At build time this writes sw.js, a small service worker that
// keeps a copy of the course in the browser after the first visit, so every
// lesson, problem and the lab still work with no network.
//
// - The page itself (index.html) is fetched from the network first, so a new
//   version shows as soon as you are online, and the saved copy is used when
//   you are not.
// - Everything else (scripts, styles, fonts, icons) has a hash in its name or
//   never changes, so the saved copy is used first.
// - Each build gets its own cache name, and old caches are removed once the
//   new version is ready.
import type { Plugin } from 'vite'
import { createHash } from 'node:crypto'

// files from public/ that are not part of the bundle
const PUBLIC = ['favicon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest']

/** which built files to save on the first visit */
export function precacheList(files: string[]): string[] {
  const keep = files.filter(f =>
    /\.(js|css|html|svg|png|webmanifest)$/.test(f) ||
    // fonts: only the Latin sets the course text uses; others are saved when first needed
    (/\.(woff2?)$/.test(f) && /latin(?!-ext)/.test(f)))
  return ['./', ...[...new Set([...keep, ...PUBLIC])].filter(f => f !== 'sw.js').sort().map(f => './' + f)]
}

export function serviceWorkerSource(files: string[], version: string): string {
  return `// BossGit offline mode (made at build time by scripts/service-worker-plugin.ts)
const CACHE = 'bossgit-${version}'
const FILES = ${JSON.stringify(files)}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('bossgit-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  if (req.mode === 'navigate') {
    // the page: network first, asking the server whether it changed (no-cache),
    // so a new version shows at once; the saved copy when offline
    event.respondWith(fetch(req, { cache: 'no-cache' })
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./', copy)); return res })
      .catch(() => caches.match('./').then(r => r || caches.match('./index.html'))))
    return
  }
  // everything else: the saved copy first, else the network (and save it)
  event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)) }
    return res
  })))
})
`
}

export default function serviceWorker(): Plugin {
  return {
    name: 'bossgit-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = precacheList(Object.keys(bundle))
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12)
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(files, version) })
    },
  }
}
