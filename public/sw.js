/* Service worker de la app de Actas SIOMA.
 * Estrategia: cache en tiempo de ejecución (runtime caching).
 * La primera vez que abres la app CON internet, se guardan en caché todos
 * los archivos (HTML, JS, CSS, imágenes). A partir de ahí la app abre y
 * funciona SIN conexión. Cuando hay internet, actualiza la caché en segundo
 * plano (stale-while-revalidate).
 *
 * Si cambias el código y reconstruyes, sube el número de versión (v1 -> v2)
 * para que los equipos reciban la versión nueva.
 */
const CACHE = "acta-sioma-v1";

self.addEventListener("install", (event) => {
  // Activa el SW nuevo de inmediato, sin esperar a cerrar pestañas.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Borra cachés de versiones anteriores.
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;

  // Solo manejamos GET del mismo origen; lo demás (POST al backend, etc.) pasa directo.
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);

      const fetchAndUpdate = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            cache.put(req, res.clone());
          }
          return res;
        })
        .catch(() => null);

      // Si ya está en caché, respóndelo ya y actualiza por detrás.
      if (cached) {
        fetchAndUpdate;
        return cached;
      }

      // No estaba en caché: intenta red.
      const res = await fetchAndUpdate;
      if (res) return res;

      // Sin red y sin caché: para navegaciones, devuelve el index cacheado.
      if (req.mode === "navigate") {
        const index =
          (await cache.match("index.html")) ||
          (await cache.match("./")) ||
          (await cache.match("/"));
        if (index) return index;
      }
      return new Response("Sin conexión", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    })()
  );
});
