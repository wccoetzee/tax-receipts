// Service worker: makes the app installable and lets it open quickly.
// Network first, so a new version on GitHub Pages is picked up the next time you open the app online.
// Google and Claude API calls are never cached.
const CACHE = "tax-receipts-v1";
const SHELL = ["./", "index.html", "styles.css", "manifest.webmanifest", "js/app.js", "js/google.js", "js/ai.js",
  "js/categories.js", "js/rules.js", "js/image.js", "js/store.js", "js/config.js", "js/demo.js",
  "vendor/anthropic-sdk.mjs", "vendor/jspdf.umd.min.js", "icons/icon-192.png", "icons/icon-512.png"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
