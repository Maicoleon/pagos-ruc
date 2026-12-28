// Cuando sale el resultado de la "Consulta general", ofrece explicarlo ahí mismo.
// Solo lee: no hace clics, no llena campos y no funciona en la página de inicio de sesión.
// Del RUC conserva el último dígito. No guarda el nombre ni envía nada por internet.
(() => {
  const PERIODO = "20\\d{2}(?:0[1-9]|1[0-2])";
  let ultimo = "";
  let espera;
  let panel = null;

  // Arma un texto con lo necesario, en el mismo formato que la app sabe leer.
  function resumir(texto) {
    if (!/DETALLE DE DECLARACIONES Y PAGOS/i.test(texto)) return null;
    const dato = (patron) => texto.match(new RegExp(patron, "i"))?.[1];
    const digito = dato("RUC\\s*:?\\s*\\d{10}(\\d)\\b");
    const desde = dato(`DESDE\\s*:?\\s*(${PERIODO})\\b`);
    const hasta = dato(`HASTA\\s*:?\\s*(${PERIODO})\\b`);
    const formulario = dato("FORMULARIO\\s*:?\\s*(\\d{3,4}|-*\\s*TODOS)");
    if (!digito || !desde || !hasta || !formulario) return null;

    const cuerpo = texto.split(/OBSERVACIONES/i)[0];
    const inicio = cuerpo.search(new RegExp(`\\b${PERIODO}[\\s*]+\\d{3,4}[\\s*]+\\d{6,}\\b`));
    const paginas = cuerpo.match(/Anterior[\s\d.…]*Siguiente/i)?.[0] ?? "";
    const filas = inicio < 0 ? paginas : cuerpo.slice(inicio);
    return `RUC : 0000000000${digito}\nDESDE : ${desde} HASTA : ${hasta}\nFORMULARIO : ${formulario}\n${filas}`;
  }

  function crear(etiqueta, texto = "", clase = "") {
    const el = document.createElement(etiqueta);
    el.textContent = texto;
    el.className = clase;
    return el;
  }

  function boton(texto, clase, alTocar) {
    const el = crear("button", texto, clase);
    el.type = "button";
    el.addEventListener("click", alTocar);
    return el;
  }

  // El panel va en un "shadow root": no cambia el diseño ni el texto de la página.
  function abrirPanel(...contenido) {
    panel?.remove();
    panel = document.createElement("div");
    const raiz = panel.attachShadow({ mode: "open" });
    const estilo = crear("style", `
      section { position: fixed; top: 16px; right: 16px; z-index: 2147483647; box-sizing: border-box;
        width: min(380px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow: auto; padding: 18px;
        border: 2px solid #17663a; border-radius: 14px; background: #fff; color: #1b2430;
        box-shadow: 0 8px 30px #0005; font: 16px/1.45 system-ui, sans-serif; }
      h2 { margin: 0 0 8px; font-size: 20px; } h3 { margin: 16px 0 4px; font-size: 16px; }
      p { margin: 0 0 8px; } ul { margin: 0 0 12px; padding: 0; list-style: none; }
      li { padding: 8px 0; border-top: 1px solid #cbd3dc; }
      .deuda { color: #b3231b; } .bien { color: #17663a; } .suave { color: #4d5a69; font-size: 14px; }
      button { width: 100%; min-height: 48px; margin-top: 8px; border: 2px solid #17663a; border-radius: 10px;
        background: #fff; color: #17663a; font: inherit; font-weight: 600; cursor: pointer; }
      button.principal { background: #17663a; color: #fff; }
      button:focus-visible { outline: 3px solid #1b2430; outline-offset: 2px; }`);
    const seccion = crear("section");
    seccion.setAttribute("role", "dialog");
    seccion.setAttribute("aria-label", "Pagos RUC, app personal");
    seccion.append(crear("p", "Pagos RUC · App personal, no es de SUNAT", "suave"), ...contenido);
    raiz.append(estilo, seccion);
    document.body.append(panel);
  }

  function cerrarPanel() {
    panel?.remove();
    panel = null;
  }

  function preguntar(resumen) {
    abrirPanel(
      crear("h2", "¿Qué quieres hacer con este resultado?"),
      boton("Analizar a detalle", "principal", () => analizarDetalle(resumen)),
      boton("Quedarme aquí", "", cerrarPanel),
      crear("p", "Si lo analizas, también se actualizan los meses en tu app.", "suave"));
  }

  async function analizarDetalle(resumen) {
    try {
      const consulta = await import(chrome.runtime.getURL("js/consulta.js"));
      const { hoyLima, nombrePeriodo } = await import(chrome.runtime.getURL("js/fechas.js"));
      const resultado = consulta.leerResultado(resumen);
      const persona = { id: "", digitoRuc: Number(resultado.ultimoDigito) };
      const meses = consulta.analizar(resultado, persona, [], hoyLima());
      const { titulo, lineas, vencidos } = consulta.describir(resultado, meses, "A este RUC");

      const lista = crear("ul");
      for (const mes of meses) {
        const fila = crear("li");
        const icono = { "pagado": "✅", "vencido": "❌", "sin-fecha": "❔" }[mes.estado] ?? "⏳";
        fila.append(crear("strong", `${icono} ${nombrePeriodo(mes.periodo)}`), crear("br"), consulta.detalleMes(mes));
        lista.append(fila);
      }
      const extra = vencidos.length
        ? [crear("p", "Si tienes la constancia de algún mes, compárala antes de volver a pagar. Por pagar tarde puede haber intereses.")]
        : [];

      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const estado = crear("p", "Guardado. Abre la app en este mismo navegador para actualizar los meses.");
      estado.setAttribute("role", "status");
      // La app borra la consulta cuando ya la guardó.
      chrome.storage.onChanged.addListener(function alCambiar(cambios) {
        const cambio = cambios[`consulta:${id}`];
        if (!cambio || cambio.newValue) return;
        chrome.storage.onChanged.removeListener(alCambiar);
        estado.textContent = "✅ Tu app ya recibió esta consulta.";
        estado.className = "bien";
      });
      await chrome.storage.local.set({ [`consulta:${id}`]: { id, texto: resumen } });
      abrirPanel(
        crear("h2", titulo.texto, titulo.clase),
        estado,
        ...lineas.map((l) => crear("p", l.texto, l.clase)),
        ...extra,
        crear("h3", "Mes por mes"), lista,
        boton("Cerrar", "principal", cerrarPanel));
    } catch {
      abrirPanel(
        crear("h2", "No se pudo analizar"),
        crear("p", "Recarga esta página y vuelve a buscar."),
        boton("Cerrar", "principal", cerrarPanel));
    }
  }

  function revisar() {
    const resumen = document.body && resumir(document.body.innerText);
    if (!resumen) {
      // Ya no se ve el resultado: la próxima búsqueda vuelve a preguntar.
      ultimo = "";
      cerrarPanel();
      return;
    }
    if (resumen === ultimo) return;
    ultimo = resumen;
    preguntar(resumen);
  }

  function programar() {
    clearTimeout(espera);
    espera = setTimeout(revisar, 600);
  }

  new MutationObserver(programar).observe(document.documentElement, {
    childList: true, subtree: true, characterData: true
  });
  programar();
})();
