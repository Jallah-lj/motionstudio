/* global self, caches, fetch, Response, URL, setTimeout */
// Lets MotionStudio open without internet. vite.config.ts fills in the file lists and writes the result to /sw.js.
// Only files of the app itself are kept: projects live in IndexedDB, and other sites are never touched.
const VERSION = '__VERSION__'
/** Needed to open and edit. */
const ESSENTIAL = __ESSENTIAL__
/** Everything in this version. The rest is kept once it has been used. */
const FILES = new Set(__FILES__)
const CACHE = `motionstudio-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(['/', ...ESSENTIAL])))
})

// Runs once no tab uses the previous version any more, so its files are never removed under an open editor.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      for (const name of await caches.keys()) {
        if (!name.startsWith('motionstudio-') || name === CACHE) continue
        const old = await caches.open(name)
        // Large files that did not change are moved along instead of downloaded again.
        for (const request of await old.keys()) {
          if (FILES.has(new URL(request.url).pathname) && !(await cache.match(request))) await cache.put(request, await old.match(request))
        }
        await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  )
})

/** The newest page when there is internet, the kept one without it or when it takes too long. */
async function page(request) {
  const kept = await caches.match('/', { cacheName: CACHE })
  const fresh = fetch(request)
  if (!kept) return fresh
  const late = new Promise((resolve) => setTimeout(() => resolve(kept.clone()), 5000))
  return Promise.race([fresh.catch(() => kept.clone()), late])
}

async function asset(request) {
  const kept = await caches.match(request, { ignoreVary: true })
  if (kept) return kept
  const response = await fetch(request)
  // A missing file is answered with the page itself, which must not be kept in its place.
  if (response.ok && !(response.headers.get('Content-Type') ?? '').includes('text/html')) {
    const copy = response.clone()
    // A full disk must not stop the app.
    void caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined)
  }
  return response
}

/** Pages of their own, which the kept editor must never stand in for. */
const OTHER_PAGES = /^\/(api\/|make\/|templates|privacy|terms)/

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (OTHER_PAGES.test(url.pathname)) return
  if (request.mode === 'navigate') event.respondWith(page(request))
  else if (url.pathname.startsWith('/assets/') || ESSENTIAL.includes(url.pathname)) event.respondWith(asset(request))
})
