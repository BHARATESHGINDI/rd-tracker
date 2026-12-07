// Minimal service worker so the app can be installed to the home screen.
// It always uses the network (no caching), so you always get the latest version and live data.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
