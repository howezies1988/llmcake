/* global self, caches, fetch, URL, Response */
// llmcake Offline-First Service Worker (caches app shell, icons, and WASM engine).
// Bump CACHE_NAME when the caching strategy changes; activate drops old caches.
// v4 served every static file cache-first forever, which pinned stale copies
// of wardrobe-catalog.json (legacy gear ids) and the WASM engine.
const CACHE_NAME = 'llmcake-pwa-v5'
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './cake-mascot-still.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './wasm/wasm_exec.js',
  './wasm/llmcake.wasm',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS).catch(() => {})),
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  // Never intercept cross-origin requests or local /v1/ API calls
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/v1/')) return

  // Network-first for HTML navigations and for files whose URL does not change
  // between deploys (catalog JSON, WASM, gear art). Cache-first only for Vite's
  // content-hashed build output under /assets/, which never changes in place.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone()
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy))
          }
          return res
        })
        .catch(() => caches.match('./index.html')),
    )
    return
  }

  const save = (res) => {
    if (res && res.ok && res.type === 'basic') {
      const copy = res.clone()
      caches.open(CACHE_NAME).then((c) => c.put(req, copy))
    }
    return res
  }

  if (isHashedBuildAsset(url)) {
    event.respondWith(caches.match(req).then((cached) => cached || fetch(req).then(save)))
    return
  }

  // Network-first with the cached copy as the offline fallback.
  event.respondWith(
    fetch(req)
      .then(save)
      .catch(() => caches.match(req).then((cached) => cached || Response.error())),
  )
})

function isHashedBuildAsset(url) {
  return /\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/.test(url.pathname)
}
