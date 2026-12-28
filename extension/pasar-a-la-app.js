// Pasa a la app las consultas leídas en SUNAT y las borra cuando la app las guarda.
(() => {
  // En otras páginas locales no hace nada. Tampoco si ya está conectada.
  if (!document.querySelector('meta[name="application-name"][content="pagos-ruc-familia"]')) return;
  if (globalThis.pagosRucConectada) return;
  globalThis.pagosRucConectada = true;
  const PREFIJO = "consulta:";
  // Si la extensión se recarga, este código queda sin conexión y lo reemplaza uno nuevo.
  const activa = () => Boolean(chrome.runtime?.id);

  async function enviar() {
    if (!activa()) return;
    window.postMessage({ tipo: "pagos-ruc/conectada" }, location.origin);
    const todo = await chrome.storage.local.get(null);
    for (const [clave, consulta] of Object.entries(todo)) {
      if (clave.startsWith(PREFIJO)) {
        window.postMessage({ tipo: "pagos-ruc/consulta", ...consulta }, location.origin);
      }
    }
  }

  window.addEventListener("message", (evento) => {
    if (evento.source !== window || evento.origin !== location.origin || !activa()) return;
    if (evento.data?.tipo === "pagos-ruc/lista") enviar();
    if (evento.data?.tipo === "pagos-ruc/recibida") {
      chrome.storage.local.remove(PREFIJO + evento.data.id);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) enviar();
  });
  chrome.storage.onChanged.addListener((cambios, area) => {
    if (area === "local" && Object.values(cambios).some((c) => c.newValue)) enviar();
  });
  enviar();
})();
