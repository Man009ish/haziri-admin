// ==========================================
// AGRIHAZIRI ADMIN PORTAL - SERVICE WORKER
// VERSION: v2.1 (Bug Fixed)
// ==========================================

const CACHE_NAME = "agrihaziri-admin-v2.1";
const ASSETS = [
  "./",
  "./index.html",
  "./dashboard.js",
  "./api.js",
  "./location.js",
  "./manifest.json",
  "./ofline.html"
];

/* ---------- INSTALL ---------- */
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
});

/* ---------- ACTIVATE ---------- */
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

/* ---------- FETCH ---------- */
self.addEventListener("fetch", (event) => {
  // 1. Google Apps Script URLs ko bypass karein
  if (event.request.url.includes("script.google.com")) {
    return;
  }

  // 2. Sirf GET requests ko handle karein
  if (event.request.method !== "GET") {
    return;
  }

  const isSameOrigin = event.request.url.startsWith(self.location.origin);

  // 3. Stale-While-Revalidate (Cache se turant dikhayein, background me update karein)
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (isSameOrigin && networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => {
          // Offline hone par navigation request ke liye ofline.html dikhayein
          if (event.request.mode === "navigate") {
            return caches.match("./ofline.html");
          }
        });

      return cachedResponse || fetchPromise;
    })
  );
});
