const CACHE_NAME = "nova-studio-shell-v2";
const APP_SHELL = ["/manifest.webmanifest", "/nova-icon.svg"];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);

    // Cache the actual built entry bundles during installation so the very
    // first controlled offline visit can load the application, not just HTML.
    const page = await fetch("/", { cache: "no-cache" });
    if (!page.ok) throw new Error("Could not fetch the NOVA app shell.");
    await cache.put("/", page.clone());

    const html = await page.text();
    const assetPaths = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
      .map(match => match[1])
      .filter(path => path.startsWith("/") && !path.startsWith("//"));

    await Promise.all(assetPaths.map(async path => {
      try {
        const response = await fetch(path, { cache: "no-cache" });
        if (response.ok && response.type === "basic") await cache.put(path, response);
      } catch {
        // Optional shell assets can be fetched again when connectivity returns.
      }
    }));

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("nova-studio-") && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put("/", response.clone());
        }
        return response;
      } catch {
        return (await caches.match(request)) || (await caches.match("/"));
      }
    })());
    return;
  }

  if (!["script", "style", "image", "font"].includes(request.destination)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") await cache.put(request, response.clone());
      return response;
    } catch {
      return new Response("", { status: 503, statusText: "Offline resource unavailable" });
    }
  })());
});
