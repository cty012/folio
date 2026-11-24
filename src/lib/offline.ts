// Offline reading for the exported site: a service worker that keeps the pages a reader has
// opened (and novels they chose to save) for when there is no connection.

export const PAGES_CACHE = "folio-pages";
export const ASSETS_CACHE = "folio-assets";
export const offlineKey = (novelId: string) => `folio:offline:${novelId}`;

/**
 * The service worker. Pages, their navigation data and other files come from the network first, so
 * readers always get the latest published text, with the saved copy as the fallback offline.
 * Next's build files have content hashes in their names, so they are served from the cache first.
 */
export function serviceWorker(build: string) {
  return `// Folio offline reading, build ${build}.
const PAGES = ${JSON.stringify(PAGES_CACHE)}, ASSETS = ${JSON.stringify(ASSETS_CACHE)};
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname === "/sw.js") return;
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.open(ASSETS).then(async cache => (await cache.match(request)) || fetch(request).then(response => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })));
    return;
  }
  // Navigation data requests carry a changing ?_rsc= value; one copy per address is enough.
  const key = url.origin + url.pathname;
  event.respondWith(caches.open(PAGES).then(async cache => {
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") cache.put(key, response.clone());
      return response;
    } catch (error) {
      const saved = (await cache.match(key)) || (request.mode === "navigate" ? await cache.match(url.origin + "/") : undefined);
      if (saved) return saved;
      throw error;
    }
  }));
});
`;
}

/** Offline reading needs a service worker, which browsers allow only over HTTPS or on this computer. */
export function offlineSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "caches" in window
    && (location.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname));
}
