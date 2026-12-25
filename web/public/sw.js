// Wordbridge offline-first app shell service worker.
// Caches same-origin production assets so the app shell, /board Picture & Needs Board, /judge guided replays, /emergency Medical ID, /partner SCA coaching & Simplify, My words, and Communication Card load offline.
// scripts/precache.mjs fills in the files and the version after each build.
const ASSETS = [];
const CACHE = "wordbridge-shell-dev";
const IS_LOCAL_DEV = self.location.hostname === "localhost" || self.location.hostname === "127.0.0.1" || self.location.hostname === "[::1]";

// The first visit loads its JS, CSS and fonts before this worker is in control, so fetch them here:
// otherwise the app would only open offline after a second visit.
async function precache() {
  const cache = await caches.open(CACHE);
  await cache.addAll(["/", "/index.html", "/manifest.webmanifest", "/icon.svg", "/privacy.html", ...ASSETS]);
}

self.addEventListener("install", (event) => {
  if (IS_LOCAL_DEV) {
    self.skipWaiting();
    return;
  }
  event.waitUntil(precache().catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  if (IS_LOCAL_DEV) {
    // Self-destruct on local dev hosts so stale caches can never hide a change.
    event.waitUntil(
      caches.keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .then(() => self.registration.unregister())
        .then(() => self.clients.matchAll({ type: "window" }))
        .then((clients) => Promise.all(clients.map((c) => c.navigate(c.url).catch(() => {}))))
    );
    return;
  }
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (IS_LOCAL_DEV) return;

  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network first, fallback to cached index.html (or "/") so /board, /partner, /emergency, /card, and /judge work offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(url.pathname === "/privacy.html" ? req : "/index.html", copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(url.pathname === "/privacy.html" ? "/privacy.html" : "/index.html").then((r) => r || caches.match("/")))
    );
    return;
  }

  // Static assets: network first with offline cache fallback.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
