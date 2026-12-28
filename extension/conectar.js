// Al instalar o recargar la extensión, conecta las pestañas de la app que ya estaban abiertas.
chrome.runtime.onInstalled.addListener(async () => {
  const pestanas = await chrome.tabs.query({
    url: ["http://127.0.0.1/*", "http://localhost/*", "https://maicoleon.github.io/pagos-ruc/*"]
  });
  await Promise.allSettled(pestanas.map(({ id }) => chrome.scripting.executeScript({
    target: { tabId: id }, files: ["extension/pasar-a-la-app.js"]
  })));
});
