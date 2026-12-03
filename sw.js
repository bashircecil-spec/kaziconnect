const CACHE_NAME = "kaziconnect-shell-v9";
const APP_SHELL = [
  "./",
  "./index.html",
  "./admin-dashboard.html",
  "./styles.css",
  "./dashboard.css",
  "./page-router.js",
  "./admin-router.js",
  "./page-templates.js",
  "./career-center-template.js",
  "./career-center.css",
  "./career-center.js",
  "./career-center-utils.js",
  "./candidate-profile.js",
  "./language.js",
  "./script.js",
  "./admin-dashboard.js",
  "./opportunity-catalog.js",
  "./firebase-session.js",
  "./manifest.webmanifest",
  "./app-icon.svg",
  "./advanced-search.css",
  "./advanced-search.js",
  "./opportunity.css",
  "./opportunity.js",
  "./cv-toolkit.css",
  "./cv-toolkit.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)),
    self.skipWaiting()
  ]));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(event.request, { cache: "no-store" });
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(event.request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await caches.match(event.request);
      if (cached) return cached;
      if (event.request.mode === "navigate") {
        const appShell = await caches.match("./index.html");
        if (appShell) return appShell;
      }
      throw error;
    }
  })());
});
