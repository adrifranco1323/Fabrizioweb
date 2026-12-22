const CACHE_NAME = 'fae-app-shell-v1'
const APP_ENTRY = '/'
// ignoreVary: los scripts de la página se piden con cabecera Origin y la copia guardada no;
// si el servidor responde "Vary: Origin", sin esto la caché no los encontraría sin conexión.
const MATCH_OPTIONS = { ignoreVary: true }

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME)
      await cache.add(APP_ENTRY)
      try {
        const response = await fetch('/precache-manifest.json', { cache: 'no-store' })
        if (response.ok) await cache.addAll(await response.json())
      } catch {
        return
      }
    })()
  )
  self.skipWaiting()
})

// Borra los archivos de versiones anteriores de la app (cada build genera nombres
// nuevos en /assets/), para que no se acumulen en el dispositivo.
async function removeStaleAssets() {
  try {
    const response = await fetch('/precache-manifest.json', { cache: 'no-store' })
    if (!response.ok) return
    const current = new Set(await response.json())
    const cache = await caches.open(CACHE_NAME)
    const keys = await cache.keys()
    await Promise.all(keys
      .filter(request => {
        const { pathname } = new URL(request.url)
        return pathname.startsWith('/assets/') && !current.has(pathname)
      })
      .map(request => cache.delete(request)))
  } catch {
    // Sin conexión: se limpia en la próxima activación
  }
}

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(removeStaleAssets)
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    // Red primero; sin conexión se usa la última versión guardada de la app
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone()
            event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(APP_ENTRY, copy)))
          }
          return response
        })
        .catch(async () => (await caches.match(APP_ENTRY, MATCH_OPTIONS)) || Response.error())
    )
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    // Los archivos de /assets/ llevan un hash en el nombre y nunca cambian: caché primero
    event.respondWith(cacheFirst(event))
    return
  }

  if (url.pathname === '/favicon.svg' || url.pathname === '/manifest.webmanifest') {
    // Pueden cambiar sin cambiar de nombre: red primero, caché si no hay conexión
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone()
            event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)))
          }
          return response
        })
        .catch(async () => (await caches.match(request, MATCH_OPTIONS)) || Response.error())
    )
  }
})

async function cacheFirst(event) {
  const cached = await caches.match(event.request, MATCH_OPTIONS)
  if (cached) return cached
  const response = await fetch(event.request)
  if (response.ok) {
    const copy = response.clone()
    event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)))
  }
  return response
}
