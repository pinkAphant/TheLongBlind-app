const CACHE = "long-blind-v3";

const STATIC_EXT_RE = /\.(?:js|mjs|css|glb|ttf|woff2?|png|ico|wav|wasm)$/i;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.headers.get("upgrade") === "websocket") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/og")) return;
  if (!STATIC_EXT_RE.test(url.pathname)) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) {
        fetch(request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(request, res.clone());
            }
          })
          .catch(() => {});
        return cached;
      }
      const res = await fetch(request);
      if (res && res.ok) {
        cache.put(request, res.clone());
      }
      return res;
    }),
  );
});
