const CACHE_NAME = "agrihaziri-admin-v2";
const ASSETS = [
  "./",
  "./index.html",
  "./dashboard.js",
  "./api.js",
  "./locations.js",
  "./manifest.json",
  "./icon.png"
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
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});