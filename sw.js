// ==========================================
// AGRIHAZARI ADMIN PORTAL - SERVICE WORKER
// VERSION: v2.0 (Secure & Advanced)
// ==========================================

const CACHE_NAME = "agrihaziri-admin-v2";
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./dashboard.js",
  "./api.js",
  "./locations.js",
  "./manifest.json",
  "./icon.png"
];

// =====================
// 1. INSTALL: एसेट्स कैश करें
// =====================
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log("🛡️ Static assets cached successfully");
      return cache.addAll(STATIC_ASSETS);
    }).catch((err) => {
      console.error("⚠️ Failed to cache assets:", err);
    })
  );
});

// =====================
// 2. ACTIVATE: पुराने कैश साफ करें
// =====================
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    }).then(() => {
      console.log("🧹 Old caches cleared. Taking control of clients.");
      self.clients.claim(); // तुरंत सभी टैब्स पर कंट्रोल ले लेता है
    })
  );
});

// =====================
// 3. FETCH: स्मार्ट रणनीति (Security + Performance)
// =====================
self.addEventListener("fetch", (event) => {
  // 1. Google Apps Script URLs को skip करें (CORS बचाने के लिए पहले की तरह)
  if (event.request.url.includes("script.google.com")) {
    return; 
  }

  // 2. केवल GET requests को cache करें, POST requests सीधे नेटवर्क पर जाएं
  if (event.request.method !== "GET") {
    // POST/PUT/DELETE: नेटवर्क पर जाएं, कैश न करें
    event.respondWith(fetch(event.request));
    return;
  }

  // 3. Same-Origin Check (Security): केवल अपने डोमेन के संसाधन कैश करें
  const origin = self.location.origin;
  const isSameOrigin = event.request.url.startsWith(origin);

  // 4. Stale-while-revalidate Strategy
  //    - सबसे पहले कैश से पुराना डेटा लाएं (तुरंत दिखे)
  //    - फिर पीछे-पीछे नेटवर्क से नया डेटा लाएं और कैश अपडेट करें
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (isSameOrigin && cachedResponse) {
        // कैश से डेटा दिखाएं, लेकिन पीछे नेटवर्क अपडेट करें
        const fetchPromise = fetch(event.request)
          .then((networkResponse) => {
            // नेटवर्क से सफल जवाब आया तो कैश अपडेट करें (TTL: 15 min approx)
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(event.request, networkResponse.clone());
              });
            }
            return networkResponse;
          })
          .catch(() => {}); // ने트워क एरर पर कुछ न करें

        return cachedResponse.fetchPromise; // Wait for both, but serve cached immediately
      }

      // 5. अगर कैश में न हो, तो नेटवर्क से लाएं
      return fetch(event.request).catch(() => {
        // नेटवर्क फेल होने पर कस्टम ऑफलाइन पेज दिखाएं (अगर मांगा गया HTML हो)
        if (event.request.headers.get("Accept").includes("text/html")) {
          return caches.match("./offline.html");
        }
        return new Response("You are offline. Please check your connection.", {
          status: 503,
          statusText: "Service Unavailable"
        });
      });
    })
  );
});
