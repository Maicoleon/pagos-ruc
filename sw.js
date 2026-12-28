// Permite abrir la app sin internet.
// Con internet siempre se usa la versión publicada más reciente; la guardada es el respaldo.
const GUARDADO = "pagos-ruc-app";
const ESPERA_MAXIMA = 5000;
const ARCHIVOS = [
  "./", "css/estilos.css", "manifest.webmanifest",
  "js/app.js", "js/almacenamiento.js", "js/config.js", "js/consulta.js", "js/cronograma.js",
  "js/fechas.js", "js/ia.js", "js/preguntas.js", "js/recordatorio.js",
  "icons/icono-192.png", "icons/icono-512.png"
];

self.addEventListener("install", (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(GUARDADO);
    await cache.addAll(ARCHIVOS.map((a) => new Request(a, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (evento) => evento.waitUntil(self.clients.claim()));

async function responder(pedido) {
  const cache = await caches.open(GUARDADO);
  // Las pantallas van después de "#", así que toda navegación es la misma página.
  const clave = pedido.mode === "navigate" ? "./" : pedido;
  const guardado = await cache.match(clave, { ignoreSearch: true });
  const deInternet = fetch(pedido.url, { cache: "no-cache" }).then(async (respuesta) => {
    if (respuesta.ok) await cache.put(clave, respuesta.clone());
    return respuesta;
  });
  if (!guardado) return deInternet;
  deInternet.catch(() => {});
  const espera = new Promise((listo) => setTimeout(listo, ESPERA_MAXIMA, null));
  try {
    const respuesta = await Promise.race([deInternet, espera]);
    return respuesta?.ok ? respuesta : guardado;
  } catch {
    return guardado;
  }
}

self.addEventListener("fetch", (evento) => {
  const { request } = evento;
  // Solo los archivos de la app. Las preguntas a la IA y SUNAT no pasan por aquí.
  if (request.method === "GET" && request.url.startsWith(self.registration.scope)) {
    evento.respondWith(responder(request));
  }
});
