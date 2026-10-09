/* Mathletico service worker — generated at build time by vite.config.ts (do not edit sw.js). */
const VERSION = '__VERSION__'
const CACHE = `mathletico-${VERSION}`
const ASSETS = __ASSETS__

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('mathletico-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// Cache first: everything the game needs is precached. Page loads fall back to the cached shell,
// so the app opens offline; a new version is picked up on the next launch after it installs.
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return
  event.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then(hit => {
      if (hit) return hit
      if (req.mode === 'navigate') return caches.match('./', { ignoreVary: true }).then(shell => shell ?? fetch(req))
      return fetch(req)
    }),
  )
})
