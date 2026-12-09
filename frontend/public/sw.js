// Cache only the static app shell. API responses and same-origin requests with
// query strings (which may contain invitation tokens) are deliberately excluded.
const CACHE_NAME = 'escala-pwa-shell-v1'
const CACHE_PREFIX = 'escala-pwa-'
const APP_SHELL_URL = new URL(self.registration.scope).href
const SCOPE_URL = new URL(self.registration.scope)
const STATIC_FILES = [
  'manifest.webmanifest',
  'favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
]

function isInScope(url) {
  return url.origin === SCOPE_URL.origin && url.pathname.startsWith(SCOPE_URL.pathname)
}

async function fetchAndCache(cache, url) {
  const response = await fetch(url, { cache: 'reload' })
  if (!response.ok) {
    throw new Error(`Failed to precache ${url}: ${response.status}`)
  }
  await cache.put(url, response)
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME)
      const shellResponse = await fetch(APP_SHELL_URL, { cache: 'reload' })
      if (!shellResponse.ok) {
        throw new Error(`Failed to precache the app shell: ${shellResponse.status}`)
      }

      const html = await shellResponse.clone().text()
      await cache.put(APP_SHELL_URL, shellResponse)

      const builtAssets = Array.from(
        html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))["']/gi),
        (match) => new URL(match[1], APP_SHELL_URL),
      )
        .filter(isInScope)
        .map((url) => url.href)
      const staticAssets = STATIC_FILES.map((file) => new URL(file, APP_SHELL_URL).href)

      await Promise.all(
        [...new Set([...builtAssets, ...staticAssets])].map((url) => fetchAndCache(cache, url)),
      )
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys()
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (!isInScope(url)) return

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request)
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME)
            // Store navigations under the clean app URL, never under a URL
            // that might include an invitation token or other query data.
            await cache.put(APP_SHELL_URL, response.clone())
          }
          return response
        } catch {
          const cache = await caches.open(CACHE_NAME)
          return (
            (await cache.match(APP_SHELL_URL)) ||
            new Response('Escala está indisponível offline.', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          )
        }
      })(),
    )
    return
  }

  // Avoid persisting token-like query parameters and never cache API/XHR/fetch
  // responses. Only static browser-managed resources use the asset cache.
  if (url.search || !['font', 'image', 'manifest', 'script', 'style'].includes(request.destination)) {
    return
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME)
      const cachedResponse = await cache.match(request)
      if (cachedResponse) return cachedResponse

      const response = await fetch(request)
      if (response.ok) await cache.put(request, response.clone())
      return response
    })(),
  )
})
