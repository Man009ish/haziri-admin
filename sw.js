// ==========================================
// AGRIHAZIRI ADMIN PORTAL - SERVICE WORKER
// VERSION: v3.0 (Fixed Fetch & Offline Bug)
// ==========================================

const CACHE_NAME = "agrihaziri-admin-v3";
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
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .catch((err) => console.log("Cache registration bypassed/failed during install:", err))
  );
});

/* ---------- ACTIVATE ---------- */
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

/* ---------- FETCH ---------- */
self.addEventListener("fetch", (event) => {
  // Google App Scripts (API) और POST रिक्वेस्ट को सर्विस वर्कर से बाहर रखें
  if (event.request.method !== "GET" || event.request.url.includes("script.google.com")) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        // बैकग्राउंड में रीवैलिडेट करें (Network-First approach for cached resources)
        fetch(event.request.clone())
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(event.request, networkResponse);
              });
            }
          })
          .catch(() => { /* Background sync fail silent */ });
        
        return cachedResponse; // तुरंत कैश किया हुआ रिस्पांस लौटाएं
      }

      // अगर कैश में नहीं है, तो नेटवर्क से लाएं
      return fetch(event.request).catch((error) => {
        // अगर ऑफलाइन हैं या नेटवर्क एरर है, तो इंडेक्स पेज दिखाएं (ERR_FAILED से बचाव)
        if (event.request.mode === "navigate") {
          return caches.match("./index.html") || caches.match("./");
        }
        throw error;
      });
    })
  );
});
