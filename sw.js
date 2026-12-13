/* 櫻花小鎮物語 Sakura Town Story — service worker (v1.3.1).
   Keep CACHE_VERSION in step with VERSION in the game bundle and
   version.json / CHANGELOG.md on every release: a new cache name is
   what makes the browser treat this as an update. The page registers
   this file, asks a waiting worker to SKIP_WAITING, and reloads once
   when control changes. Town saves live in localStorage and are
   never touched here. */
var CACHE_VERSION = "1.3.1"; // v1.3.1
var CACHE = "sakura-town-story-v" + CACHE_VERSION;

var PRECACHE_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/version.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/og-image.png",
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* Best-effort precache: bypass the HTTP cache so an update really
         fetches the new files, and ignore anything that 404s in this
         deployment layout instead of failing the whole install. */
      return Promise.all(
        PRECACHE_URLS.map(function (url) {
          return cache
            .add(new Request(url, { cache: "reload" }))
            .catch(function () { return undefined; });
        })
      );
    })
  );
});

/* The page sends this when a newer worker is waiting, so the update
   applies immediately instead of on some later visit. */
self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) { return key !== CACHE; })
            .map(function (key) { return caches.delete(key); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    /* Page loads: network first so a fresh deploy is picked up at once,
       cached copy only when offline (the old version keeps playing). */
    event.respondWith(
      fetch(request)
        .then(function (response) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put("/index.html", copy).catch(function () {});
          });
          return response;
        })
        .catch(function () {
          return caches
            .match("/index.html", { ignoreSearch: true })
            .then(function (cached) { return cached || caches.match("/"); });
        })
    );
    return;
  }

  /* Static files (icons, manifest, og-image, ...): serve the cached
     copy instantly, refresh it in the background. After an update the
     versioned cache was precached with cache:"reload", so this never
     pins a stale build. */
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      var network = fetch(request)
        .then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE).then(function (cache) {
              cache.put(request, copy).catch(function () {});
            });
          }
          return response;
        })
        .catch(function () { return cached; });
      return cached || network;
    })
  );
});
