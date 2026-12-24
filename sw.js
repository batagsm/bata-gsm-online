const CACHE_NAME = "bata-gsm-v2";
const CORE_ASSETS = [
    "./",
    "./index.html",
    "./manifest.json",
    "./icon.png"
];

// Install only essential same-origin files. Third-party CDN outages must not
// prevent the app shell from being installed.
self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(CORE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

// Remove old app-shell caches after the new worker has installed.
self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(
                keys.filter((key) => key.startsWith("bata-gsm-") && key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

// Keep cross-origin requests (fonts/CDNs/Firebase) under the browser's normal
// network and cache policies. Handle only same-origin GET requests here.
self.addEventListener("fetch", (event) => {
    const request = event.request;
    if (request.method !== "GET") return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request)
                .then((response) => {
                    if (response && response.ok) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                    }
                    return response;
                })
                .catch(async () => {
                    return (await caches.match(request)) ||
                        (await caches.match("./index.html")) ||
                        Response.error();
                })
        );
        return;
    }

    event.respondWith(
        caches.match(request).then(async (cached) => {
            if (cached) return cached;

            try {
                const response = await fetch(request);
                if (response && response.ok && response.type === "basic") {
                    const copy = response.clone();
                    const cache = await caches.open(CACHE_NAME);
                    await cache.put(request, copy);
                }
                return response;
            } catch (error) {
                return Response.error();
            }
        })
    );
});
