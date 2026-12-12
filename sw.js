// ==========================================
// AGRIHASARI ADMIN PORTAL - SERVICE WORKER
// VERSION: v2.0 (Secure & Advanced)
// ==========================================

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
  // 1️⃣ Google Apps Script URLs को बायपास (security)
  if (event.request.url.includes("script.google.com")) {
    return;
  }

  // 2️⃣ केवल GET अनुरोधों को कैश/रीवैलिडेशन दें, अन्य सीधे नेटवर्क पर भेजें
  if (event.request.method !== "GET") {
    event.respondWith(fetch(event.request));
    return;
  }

  const origin = self.location.origin;
  const isSameOrigin = event.request.url.startsWith(origin);

  // 3️⃣ कैश से डेटा दिखाएं (immediate), फिर पीछे‑पीछे नेटवर्क अपडेट करें
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (isSameOrigin && cachedResponse) {
        const fetchPromise = fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, networkResponse.clone()));
            }
            return networkResponse;
          })
          .catch(() => {});
        return cachedResponse.fetchPromise;
      }
      else {
        return fetch(event.request).catch(() => caches.match(event.request));
      }
    })
  );
});
