// ConferenceHub check-in desk: lets an open desk reload and keep scanning when the venue Wi-Fi drops.
// Scans themselves are queued in IndexedDB by the page; this worker only keeps the page and its files available.
// The desk is usually reached by a click inside the site, which the worker never sees as a page load, so the desk
// also asks it to keep the page ("keep" message).
const VERSION = "cm-desk-v1";
const DESK = /^\/(en|si|ta)\/dashboard\/conferences\/[^/]+\/check-in\/?$/;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

/** Saves the desk page, the files its HTML names and the files the open desk has already loaded. */
async function keep(page, loaded) {
  const cache = await caches.open(VERSION);
  const response = await fetch(page);
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  await cache.put(page, response);
  const files = new Set([...loaded, ...(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) || []), "/logo.svg"]);
  await Promise.all(
    [...files].map(async (file) => {
      const url = new URL(file, self.location.origin);
      if (url.origin !== self.location.origin || (await cache.match(url.href))) return;
      const asset = await fetch(url.href).catch(() => null);
      if (asset && asset.ok) await cache.put(url.href, asset);
    }),
  );
}

self.addEventListener("message", (event) => {
  const data = event.data;
  if (data?.type !== "keep" || !DESK.test(data.page)) return;
  event.waitUntil(keep(data.page, data.files).catch(() => undefined));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Built files never change under the same name: cache first.
  if (url.pathname.startsWith("/_next/static/") || url.pathname === "/logo.svg") {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(VERSION).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // The desk page: always try the network, fall back to the last copy when offline.
  if (request.mode === "navigate" && DESK.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreVary: true }).then((hit) => hit || Response.error())),
    );
  }
});
