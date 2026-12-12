// ==========================================
// AGRIHAZIRI PRO ADMIN - SERVICE WORKER v3.0
// ==========================================

const CACHE_NAME = "agrihaziri-admin-v3.0";
const ASSETS = [
  "./",
  "./index.html",
  "./dashboard.js",
  "./api.js",
  "./location.js",
  "./manifest.json",
  "./ofline.html"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.url.includes("script.google.com")) return;
  if (event.request.method !== "GET") return;

  const isSameOrigin = event.request.url.startsWith(self.location.origin);

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (isSameOrigin && networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          if (event.request.mode === "navigate") {
            return caches.match("./ofline.html");
          }
        });

      return cachedResponse || fetchPromise;
    })
  );
});
