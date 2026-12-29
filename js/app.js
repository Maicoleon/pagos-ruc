// Interfaz y eventos.
import {
  leer, leerCopia, guardar, esPeriodo, buscarPago, conPago, sinPago,
  corregirNoPagado, fueCorregido
} from "./almacenamiento.js";
import { SUNAT_URL, SUNAT_URL_CONSULTA, PASOS } from "./config.js";
import {
  MESES, cuantos, hoyLima, nombrePeriodo, fechaCorta, estadoPeriodo,
  marcarRevisados, periodosDe, periodosHistorial, mesesQueFaltan
} from "./fechas.js";
import {
  leerResultado, analizar, esCompleto, detalleMes, listaMeses
} from "./consulta.js";
import {
  URL_CLAVE, borrarClave, enlaceActivar, guardarClave, leerClave, pareceClave, preguntarIA
} from "./ia.js";
import { SUGERENCIAS, responder } from "./preguntas.js";
import { avisosPendientes, crearICS, enlaceCalendario, proximoPago } from "./recordatorio.js";

const NOMBRE_ESTADO = {
  "pagado": "Pagado",
  "al-dia": "Al día",
  "por-vencer": "Por vencer",
  "vencido": "Vencido",
  "sin-fecha": "Sin fecha"
};

const contenido = document.getElementById("contenido");
const aviso = document.getElementById("aviso");
let datos;
let origen = "inicio";       // pantalla a la que se vuelve desde Pagar o Ya pagué
let avisoPendiente = null;   // aviso que se muestra al llegar a la siguiente pantalla
const filtro = { persona: "", anio: "" };
const ANIOS_LISTA = ["2026", "2027"];
let lista = { anio: null, editando: false };   // qué año de la checklist está abierto
let listaPendiente = null;                     // año que se abre al llegar a la siguiente pantalla

// Crea un elemento. El texto siempre entra como texto, nunca como HTML.
function crear(etiqueta, atributos = {}, ...hijos) {
  const el = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor === true) el.setAttribute(clave, "");
    else if (valor !== false) el.setAttribute(clave, valor);
  }
  el.append(...hijos);
  return el;
}

function avisar(texto, deshacer) {
  aviso.replaceChildren(texto);
  if (deshacer) aviso.append(boton("Deshacer", deshacer));
  aviso.hidden = !texto;
}

function boton(texto, alTocar, atributos = {}) {
  const el = crear("button", { class: "boton", type: "button", ...atributos }, texto);
  el.addEventListener("click", alTocar);
  return el;
}

// Guarda y solo cambia los datos en pantalla si se pudo guardar.
function aplicar(nuevos) {
  try {
    guardar(nuevos);
  } catch {
    avisar("No se pudo guardar en este celular. Revisa que el navegador no esté en modo privado.");
    return false;
  }
  datos = nuevos;
  return true;
}

function irA(vista, ...argumentosAviso) {
  if (location.hash === `#${vista}`) {
    listaPendiente = null;
    refrescar();
    avisar(...argumentosAviso);
  } else {
    avisoPendiente = argumentosAviso;
    location.hash = vista;
  }
}

// Devuelve el pago de un mes a como estaba antes, sin tocar los demás datos.
function deshacerPago(personaId, periodo, anterior) {
  const nuevos = anterior ? conPago(datos, anterior) : sinPago(datos, personaId, periodo);
  if (!aplicar(nuevos)) return;
  if (!esFormulario()) refrescar();
  avisar("Listo, se deshizo el cambio.");
}

function textoDias({ estado, dias }) {
  if (estado === "sin-fecha") return "No tenemos la fecha de este mes. Revísala en SUNAT.";
  if (dias === 0) return "Vence hoy";
  if (dias < 0) return `Venció hace ${cuantos(-dias, "día", "días")}`;
  return dias === 1 ? "Falta 1 día" : `Faltan ${dias} días`;
}

function etiquetaEstado(estado) {
  return crear("span", { class: `estado ${estado}` }, NOMBRE_ESTADO[estado]);
}

function botonesPago(persona, periodo) {
  const ruta = `${persona.id}/${periodo}`;
  const detalle = `${nombrePeriodo(periodo)} de ${persona.nombre}`;
  return crear("div", { class: "fila" },
    crear("a", { class: "boton principal", href: `#pagar/${ruta}`, "aria-label": `Pagar ${detalle}` }, "Pagar"),
    crear("a", { class: "boton", href: `#pague/${ruta}`, "aria-label": `Ya pagué ${detalle}` }, "Ya pagué"));
}

// Nombre con el botón para hacer preguntas sobre ese RUC.
function tituloPersona(persona) {
  return crear("div", { class: "fila" },
    crear("h2", {}, persona.nombre),
    crear("a", {
      class: "boton corto", href: `#preguntar/${persona.id}`,
      "aria-label": `Preguntar sobre el RUC de ${persona.nombre}`
    }, "Preguntar"));
}

function botonMeses(persona) {
  return crear("a", {
    class: "boton", href: `#consultar/${persona.id}`, "aria-label": `Ver los meses de ${persona.nombre}`
  }, "Ver meses");
}

function faltaDigito(persona) {
  return crear("section", { class: "tarjeta" },
    tituloPersona(persona),
    crear("p", {}, "Falta indicar el último dígito del RUC para saber las fechas."),
    crear("a", { class: "boton", href: "#ajustes" }, "Completar en Ajustes"),
    botonMeses(persona));
}

const textoPagado = (fecha) =>
  (fecha ? `Pagado el ${fechaCorta(fecha)}` : "Pagado (sin fecha anotada)");

function restaurar(anteriores, vista) {
  if (aplicar(anteriores)) irA(vista, "Listo, se deshizo el cambio.");
}

function tarjetaInicio(persona, hoy) {
  if (persona.digitoRuc === null) return faltaDigito(persona);
  const periodos = periodosDe(persona, datos.pagos, hoy);
  const periodo = periodos.find((p) => p.estado !== "pagado") ?? periodos.at(-1);
  const { vencidos } = mesesQueFaltan(persona, datos.pagos, hoy);

  const tarjeta = crear("section", { class: `tarjeta borde-${periodo.estado}` },
    tituloPersona(persona),
    crear("div", { class: "fila periodo" },
      crear("strong", {}, nombrePeriodo(periodo.periodo)), etiquetaEstado(periodo.estado)));
  if (periodo.estado !== "pagado") {
    tarjeta.append(crear("p", { class: "dias" }, textoDias(periodo)));
  }
  if (periodo.vence) {
    tarjeta.append(crear("p", {}, `Fecha de vencimiento: ${fechaCorta(periodo.vence)}`));
  }
  if (vencidos.length) {
    tarjeta.append(crear("p", { class: "deuda" },
      `${cuantos(vencidos.length, "mes vencido", "meses vencidos")}, desde ${nombrePeriodo(vencidos[0].periodo)}`));
  }
  if (periodo.estado === "pagado") {
    const { fechaPago } = buscarPago(datos, persona.id, periodo.periodo);
    tarjeta.append(crear("p", { class: "bien" }, textoPagado(fechaPago)));
  } else {
    tarjeta.append(botonesPago(persona, periodo.periodo));
  }
  tarjeta.append(botonMeses(persona));
  return tarjeta;
}

function verInicio(hoy) {
  return [
    crear("h1", { tabindex: "-1" }, "Pagos RUC"),
    crear("p", { class: "suave" }, `Hoy es ${fechaCorta(hoy)}`),
    ...datos.personas.map((p) => tarjetaInicio(p, hoy))
  ];
}

function grupoMeses(titulo, persona, meses) {
  if (!meses.length) return [];
  return [
    crear("h3", {}, titulo),
    crear("ul", { class: "meses" }, ...meses.map((mes) =>
      crear("li", {},
        crear("div", { class: "fila" },
          crear("strong", {}, nombrePeriodo(mes.periodo)), etiquetaEstado(mes.estado)),
        crear("p", {}, mes.vence
          ? `${textoDias(mes)} (${fechaCorta(mes.vence)})`
          : textoDias(mes)),
        botonesPago(persona, mes.periodo))))
  ];
}

function tarjetaFaltan(persona, hoy) {
  if (persona.digitoRuc === null) return faltaDigito(persona);
  const { vencidos, sinFecha, aTiempo } = mesesQueFaltan(persona, datos.pagos, hoy);

  const resumen = vencidos.length
    ? crear("p", { class: "deuda" },
      `Le ${vencidos.length === 1 ? "falta 1 pago" : `faltan ${vencidos.length} pagos`}, desde ${nombrePeriodo(vencidos[0].periodo)}`)
    : crear("p", { class: "bien" }, sinFecha.length
      ? "Sin vencidos entre los meses con fecha conocida"
      : "No tiene pagos vencidos");

  return crear("section", { class: "tarjeta" },
    tituloPersona(persona),
    resumen,
    crear("p", { class: "suave" }, `Revisado desde ${nombrePeriodo(persona.desde)}`),
    ...grupoMeses("Vencidos", persona, vencidos),
    ...grupoMeses("Sin fecha conocida", persona, sinFecha),
    ...grupoMeses("Todavía a tiempo", persona, aTiempo));
}

function verFaltan(hoy) {
  return [
    crear("h1", { tabindex: "-1" }, "Pagos que faltan"),
    crear("p", { class: "suave" },
      "Es lo que está anotado en esta app. No se consulta a SUNAT."),
    ...datos.personas.map((p) => tarjetaFaltan(p, hoy)),
    crear("p", { class: "suave" },
      "Para cambiar el mes de inicio, entra a ", crear("a", { href: "#ajustes" }, "Ajustes"), ".")
  ];
}

function enlaceExterno(texto, href, clase) {
  return crear("a", { class: clase, href, target: "_blank", rel: "noopener noreferrer" }, texto);
}

function verPagar(hoy, persona, periodo) {
  const ruta = `${persona.id}/${periodo}`;
  const mes = estadoPeriodo(periodo, persona.digitoRuc, false, hoy);

  const pregunta = crear("section", { class: "tarjeta", hidden: sessionStorage.getItem("sunat-abierto") !== ruta },
    crear("h2", {}, "¿Ya terminaste el pago?"),
    crear("a", { class: "boton principal", href: `#pague/${ruta}` }, "Sí, ya pagué"),
    crear("a", { class: "boton", href: `#${origen}` }, "Todavía no"));

  const abrir = enlaceExterno("Abrir SUNAT", SUNAT_URL, "boton principal");
  abrir.addEventListener("click", () => {
    sessionStorage.setItem("sunat-abierto", ruta);
    pregunta.hidden = false;
  });

  return [
    crear("h1", { tabindex: "-1" }, `Pago de ${persona.nombre}`),
    crear("p", { class: "dias" }, nombrePeriodo(periodo)),
    crear("p", {}, mes.vence ? `${textoDias(mes)} (${fechaCorta(mes.vence)})` : textoDias(mes)),
    crear("section", { class: "tarjeta" },
      crear("h2", {}, "Pasos en SUNAT"),
      crear("p", { class: "suave" }, "Son para el Nuevo RUS. En otro régimen, los pasos cambian."),
      crear("ol", {}, ...PASOS.map((paso) => crear("li", {}, paso)))),
    abrir,
    crear("p", { class: "suave" }, `Escribe el RUC, usuario y clave de ${persona.nombre} en la página de SUNAT, nunca en esta app.`),
    pregunta,
    crear("a", { class: "boton", href: `#${origen}` }, "Volver")
  ];
}

function verPague(hoy, persona, periodo) {
  const pago = buscarPago(datos, persona.id, periodo);
  const formulario = crear("form", { class: "tarjeta" },
    crear("label", { for: "fecha" }, "Fecha de pago"),
    crear("input", {
      id: "fecha", name: "fecha", type: "date", required: true,
      min: "2000-01-01", max: hoy, value: pago ? pago.fechaPago ?? "" : hoy
    }),
    crear("label", { for: "monto" }, "Monto en soles (opcional)"),
    crear("input", {
      id: "monto", name: "monto", type: "number", inputmode: "decimal",
      min: "0", step: "0.01", value: pago?.monto ?? ""
    }),
    crear("label", { for: "operacion" }, "Número de operación (opcional)"),
    crear("input", {
      id: "operacion", name: "operacion", maxlength: "30", autocomplete: "off",
      value: pago?.operacion ?? ""
    }),
    crear("p", { class: "suave" }, "No escribas claves ni números de tarjeta."),
    crear("button", { class: "boton principal", type: "submit" }, "Guardar"),
    crear("a", { class: "boton", href: `#${origen}` }, "Cancelar"));

  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const campos = new FormData(formulario);
    const monto = campos.get("monto");
    const anterior = buscarPago(datos, persona.id, periodo);
    const guardado = aplicar(conPago(datos, {
      personaId: persona.id,
      periodo,
      fechaPago: campos.get("fecha"),
      monto: monto === "" ? null : Number(monto),
      operacion: campos.get("operacion").trim()
    }));
    if (!guardado) return;
    sessionStorage.removeItem("sunat-abierto");
    irA(origen, `Guardado: ${nombrePeriodo(periodo)} de ${persona.nombre}.`,
      () => deshacerPago(persona.id, periodo, anterior));
  });

  return [
    crear("h1", { tabindex: "-1" }, pago ? "Editar pago" : "Ya pagué"),
    crear("p", { class: "dias" }, `${persona.nombre}: ${nombrePeriodo(periodo)}`),
    crear("p", { class: "suave" }, "La app solo lo anota. No lo verifica con SUNAT."),
    formulario
  ];
}

const ICONO_LISTA = {
  "pagado": "✅", "vencido": "❌", "por-vencer": "⏳", "al-dia": "⏳",
  "sin-fecha": "❔", "sin-revisar": "➖", "futuro": "➖"
};

// Una frase por mes, como en el panel que sale en SUNAT.
function detalleLista(persona, mes) {
  if (mes.estado === "futuro") return "Aún no toca pagar.";
  if (mes.estado === "sin-revisar") return "Sin revisar. Consúltalo en SUNAT.";
  if (mes.estado !== "pagado") return detalleMes({ ...mes, tipo: "no-aparece" });
  const { fechaPago, monto } = buscarPago(datos, persona.id, mes.periodo);
  if (!fechaPago) return "Pagado. Lo marcaste tú, sin fecha.";
  if (monto) return detalleMes({ ...mes, tipo: "pagado", fecha: fechaPago, monto });
  return `${textoPagado(fechaPago)}.`;
}

// Los 12 meses de un año, también los que la app todavía no controla.
function mesesDelAnio(persona, anio, hoy) {
  const conocidos = new Map(
    periodosHistorial(persona, datos.pagos, hoy).map((m) => [m.periodo, m]));
  return MESES.map((nombre, i) => {
    const periodo = `${anio}-${String(i + 1).padStart(2, "0")}`;
    const estado = periodo > hoy.slice(0, 7) ? "futuro" : "sin-revisar";
    return { periodo, estado, ...conocidos.get(periodo), nombre };
  });
}

function seccionLista(persona, hoy) {
  const anios = [...new Set([
    ...ANIOS_LISTA, hoy.slice(0, 4),
    ...periodosHistorial(persona, datos.pagos, hoy).map((m) => m.periodo.slice(0, 4))
  ])].sort();
  const seccion = crear("section", { class: "tarjeta" });

  const pintar = (enfocar) => {
    seccion.replaceChildren(
      crear("h2", {}, "2. Checklist de meses"),
      crear("p", { class: "suave" }, "Elige un año. Se actualiza sola cuando " +
        (esCelular ? "pegas el resultado de SUNAT." : "tocas \"Analizar a detalle\" en SUNAT.")),
      crear("div", { class: "anios" }, ...anios.map((anio) => boton(anio, () => {
        lista = { anio: lista.anio === anio ? null : anio, editando: false };
        pintar(`[data-anio="${anio}"]`);
        procesarConsultas();
      }, {
        class: `boton${lista.anio === anio ? " principal" : ""}`,
        "data-anio": anio, "aria-expanded": String(lista.anio === anio)
      }))));
    if (lista.anio) seccion.append(lista.editando ? editor() : tabla());
    if (enfocar) seccion.querySelector(enfocar)?.focus();
  };

  const tabla = () => crear("div", {},
    crear("ul", { class: "meses lista" }, ...mesesDelAnio(persona, lista.anio, hoy).map((mes) =>
      crear("li", {},
        crear("strong", {}, `${ICONO_LISTA[mes.estado]} ${nombrePeriodo(mes.periodo)}`),
        crear("p", {}, detalleLista(persona, mes))))),
    boton("Editar", () => {
      lista.editando = true;
      pintar("input");
    }, { class: "boton editar", "aria-label": `Editar los meses de ${lista.anio}` }));

  const editor = () => {
    const meses = mesesDelAnio(persona, lista.anio, hoy);
    const cerrar = () => {
      lista.editando = false;
      pintar(".editar");
      procesarConsultas();
    };
    const formulario = crear("form", {},
      crear("p", { class: "suave" }, "Marca los meses pagados. Si quitas una marca, solo volverá si SUNAT muestra el pago."),
      crear("ul", { class: "meses lista" }, ...meses.map((mes) => crear("li", {},
        crear("label", { class: "casilla" },
          crear("input", { type: "checkbox", name: "pagado", value: mes.periodo, checked: mes.estado === "pagado" }),
          mes.nombre)))),
      crear("button", { class: "boton principal", type: "submit" }, "Guardar"),
      boton("Cancelar", cerrar));
    formulario.addEventListener("submit", (evento) => {
      evento.preventDefault();
      guardarLista(persona.id, meses, new Set(new FormData(formulario).getAll("pagado")));
    });
    return formulario;
  };

  pintar();
  return seccion;
}

function guardarLista(personaId, meses, marcados) {
  const anteriores = datos;
  let nuevos = datos;
  for (const { periodo } of meses) {
    const estaba = Boolean(buscarPago(datos, personaId, periodo));
    if (marcados.has(periodo) && !estaba) {
      nuevos = conPago(nuevos, { personaId, periodo, fechaPago: null, monto: null, operacion: "" });
    } else if (!marcados.has(periodo) && estaba) {
      nuevos = corregirNoPagado(nuevos, personaId, periodo);
      nuevos = cambiarPersona(nuevos, personaId, (p) => marcarRevisados(p, periodo, periodo));
    }
  }
  if (nuevos !== datos && !aplicar(nuevos)) return;
  lista.editando = false;
  const vista = `consultar/${personaId}`;
  if (nuevos === anteriores) irA(vista, "No hubo cambios.");
  else irA(vista, "Checklist guardada.", () => restaurar(anteriores, vista));
  if (consultas.size) procesarConsultas();
}

function cambiarPersona(origenDatos, personaId, cambio) {
  return {
    ...origenDatos,
    personas: origenDatos.personas.map((p) => (p.id === personaId ? cambio(p) : p))
  };
}

function verPreguntar(hoy, persona) {
  const charla = [];
  const registro = crear("div", { class: "charla", role: "log", "aria-label": "Respuestas" });
  const campo = crear("input", {
    id: "pregunta", name: "pregunta", maxlength: "500", autocomplete: "off", required: true
  });
  const enviar = crear("button", { class: "boton principal", type: "submit" }, "Preguntar");
  const ajusteIA = crear("section", { class: "tarjeta" });

  const agregar = (texto, clase = "burbuja") => {
    const burbuja = crear("div", { class: clase }, texto);
    registro.append(burbuja);
    burbuja.scrollIntoView({ block: "nearest" });
    return burbuja;
  };
  const responderApp = (texto) => responder(texto, persona, datos.pagos, hoy);

  const preguntar = async (texto, repetir = false) => {
    if (!repetir) agregar(texto, "burbuja mia");
    if (!leerClave()) {
      agregar(responderApp(texto) ?? "Eso no lo sé con lo que está anotado. Activa la IA gratis, aquí abajo, para preguntar lo que quieras.");
      return;
    }
    const burbuja = agregar("Pensando…");
    enviar.disabled = true;
    try {
      const respuesta = await preguntarIA(texto, charla, persona, datos.pagos, hoy);
      charla.push({ pregunta: texto, respuesta });
      burbuja.replaceChildren(respuesta,
        crear("p", { class: "suave" }, "Respuesta de Gemini. Puede equivocarse: confirma lo importante en SUNAT."));
    } catch (error) {
      const propia = responderApp(texto);
      burbuja.replaceChildren(
        propia ? `${error.message}\n\nCon lo anotado en la app: ${propia}` : error.message,
        boton("Reintentar", () => {
          if (enviar.disabled) return;
          burbuja.remove();
          preguntar(texto, true);
        }));
    } finally {
      enviar.disabled = false;
      burbuja.scrollIntoView({ block: "nearest" });
    }
  };

  const formulario = crear("form", { class: "tarjeta" },
    crear("label", { for: "pregunta" }, "Escribe tu pregunta"), campo, enviar);
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    const texto = campo.value.trim();
    if (!texto || enviar.disabled) return;
    campo.value = "";
    preguntar(texto);
  });

  const pintarAjusteIA = () => {
    if (leerClave()) {
      const estado = crear("p", { class: "suave", role: "status" });
      ajusteIA.replaceChildren(crear("details", {},
        crear("summary", {}, "✅ IA activada · Opciones y privacidad"),
        crear("p", { class: "suave" }, "Al preguntar, Google recibe tu pregunta y los meses pagados y pendientes, sin el nombre ni el RUC. En el uso gratis, Google puede usar ese texto para mejorar sus productos y puede leerlo una persona. No escribas nombres, claves ni datos privados."),
        boton("Copiar enlace para activar otro navegador", async () => {
          try {
            await navigator.clipboard.writeText(enlaceActivar());
            estado.textContent = "Enlace copiado. Ábrelo una vez en el otro navegador. Lleva tu clave: no lo compartas con nadie más.";
          } catch {
            estado.textContent = "No se pudo copiar el enlace.";
          }
        }),
        estado,
        boton("Quitar la clave", () => {
          borrarClave();
          pintarAjusteIA();
        })));
      return;
    }
    const clave = crear("input", {
      id: "clave-ia", type: "password", autocomplete: "off", required: true, "aria-describedby": "ayuda-ia"
    });
    const activar = crear("form", {},
      crear("label", { for: "clave-ia" }, "Clave de Gemini"),
      clave,
      crear("p", { class: "suave", id: "ayuda-ia" }, "No es tu Clave SOL. Se guarda solo en este navegador."),
      crear("button", { class: "boton principal", type: "submit" }, "Activar IA"));
    activar.addEventListener("submit", (evento) => {
      evento.preventDefault();
      const valor = clave.value.trim();
      if (!pareceClave(valor)) {
        avisar("Eso no parece una clave de Gemini. Cópiala completa desde Google AI Studio.");
        return;
      }
      try {
        guardarClave(valor);
      } catch {
        avisar("No se pudo guardar la clave en este navegador.");
        return;
      }
      avisar("IA activada. Haz tu primera pregunta.");
      pintarAjusteIA();
      campo.focus();
    });
    ajusteIA.replaceChildren(
      crear("h2", {}, "Activar la IA gratis"),
      crear("ol", {},
        crear("li", {}, "Abre Google AI Studio y entra con tu cuenta de Google."),
        crear("li", {}, "Toca \"Crear clave de API\" (Create API key) y cópiala."),
        crear("li", {}, "Pégala aquí. No actives la facturación en Google: así no hay cobros.")),
      enlaceExterno("Crear mi clave gratis", URL_CLAVE, "boton"),
      activar);
  };
  pintarAjusteIA();

  return [
    crear("h1", { tabindex: "-1" }, `Preguntas sobre el RUC de ${persona.nombre}`),
    registro,
    formulario,
    crear("div", { class: "sugerencias" }, ...SUGERENCIAS.map((s) => boton(s, () => {
      // Las sugeridas se responden con los datos de la app: es exacto y no gasta el límite gratis.
      agregar(s, "burbuja mia");
      agregar(responderApp(s));
    }, { class: "boton corto" }))),
    ajusteIA,
    crear("a", { class: "boton", href: `#${origen}` }, "Volver")
  ];
}

// En el celular no hay extensión: la persona copia el resultado de SUNAT y lo pega aquí.
function pasosPegar() {
  const campo = crear("textarea", { id: "pegado", rows: "3", autocomplete: "off" });
  const manual = crear("div", { hidden: true },
    crear("label", { for: "pegado" }, "Mantén el dedo en el recuadro y elige Pegar"), campo);
  campo.addEventListener("input", () => {
    const texto = campo.value;
    campo.value = "";
    if (texto.trim()) recibirPegado(texto);
  });
  return [
    crear("p", {}, "Cuando salga el resultado, mantén el dedo sobre un texto, toca \"Seleccionar todo\" y \"Copiar\". Luego vuelve aquí: si los meses no se actualizan solos, toca el botón."),
    boton("Pegar resultado de SUNAT", async () => {
      let texto;
      try {
        texto = await navigator.clipboard.readText();
      } catch {
        // Sin permiso para leer lo copiado, se pega a mano.
        manual.hidden = false;
        campo.focus();
        return;
      }
      recibirPegado(texto);
    }),
    manual
  ];
}

const MARCA_SUNAT = "pagos-ruc-fue-a-sunat";
const PLAZO_SUNAT = 30 * 60 * 1000;
let ultimoPegado = "";
let leyendo = false;

function enlaceConsulta() {
  const enlace = enlaceExterno("Abrir consulta en SUNAT", SUNAT_URL_CONSULTA, "boton principal");
  enlace.addEventListener("click", () => sessionStorage.setItem(MARCA_SUNAT, String(Date.now())));
  return enlace;
}

// Al volver de SUNAT, lee solo lo copiado. Únicamente si la persona ya dio permiso con el botón
// y abrió SUNAT desde aquí hace poco. Lo que no sea un resultado se ignora.
async function leerAlVolver() {
  if (!esCelular || leyendo || !datos || document.hidden || !document.hasFocus()) return;
  if (!(Date.now() - Number(sessionStorage.getItem(MARCA_SUNAT)) < PLAZO_SUNAT)) return;
  leyendo = true;
  try {
    const permiso = await navigator.permissions.query({ name: "clipboard-read" });
    if (permiso.state !== "granted") return;
    const texto = await navigator.clipboard.readText();
    if (texto === ultimoPegado) return;
    const resultado = leerResultado(texto);
    if (resultado?.desde && resultado.ultimoDigito !== null) recibirPegado(texto);
  } catch {
    // Este celular no lo permite (por ejemplo, iPhone): queda el botón.
  } finally {
    leyendo = false;
  }
}

window.addEventListener("focus", leerAlVolver);
document.addEventListener("visibilitychange", leerAlVolver);

// Del texto solo se usan los meses, los pagos y el último dígito del RUC. No se guarda.
function recibirPegado(texto) {
  const resultado = leerResultado(texto);
  if (!resultado) {
    avisar("Lo que copiaste no es el resultado de SUNAT. Copia toda la página del resultado e inténtalo otra vez.");
  } else if (resultado.ultimoDigito === null || !resultado.desde) {
    avisar("Falta la parte de arriba del resultado, donde sale el RUC. Toca \"Seleccionar todo\" antes de copiar.");
  } else {
    ultimoPegado = texto;
    consultas.set(`pegado-${Date.now()}`, resultado);
    procesarConsultas();
  }
}

function verConsultar(hoy, persona) {
  return [
    crear("h1", { tabindex: "-1" }, `Meses de ${persona.nombre}`),
    crear("section", { class: "tarjeta" },
      crear("h2", {}, "1. Consulta en SUNAT"),
      crear("p", {}, "Inicia sesión, elige el formulario 1611, los meses \"Desde\" y \"Hasta\", y el importe mayor o igual a cero. Toca \"Buscar\"" +
        (esCelular ? "." : " y luego \"Analizar a detalle\".")),
      crear("p", { class: "suave" }, "Si no llegas ahí, busca en el menú \"Consulta general\"." +
        (esCelular ? "" : " El panel para analizar necesita la extensión y solo sale en la computadora.")),
      enlaceConsulta(),
      ...(esCelular ? pasosPegar() : [crear("p", { id: "conexion" }, textoConexion())])),
    seccionLista(persona, hoy),
    crear("a", { class: "boton", href: `#${origen}` }, "Volver")
  ];
}

// Guarda lo que se leyó en SUNAT y muestra la checklist del año consultado.
function pasarConsulta(persona, meses, anio, mensaje) {
  const anteriores = datos;
  let nuevos = cambiarPersona(datos, persona.id, () => persona);
  for (const { periodo, fecha, monto, orden } of meses) {
    nuevos = conPago(nuevos, {
      personaId: persona.id, periodo, fechaPago: fecha, monto, operacion: `Orden ${orden}`.slice(0, 30)
    });
  }
  const cambio = JSON.stringify(nuevos) !== JSON.stringify(anteriores);
  if (cambio && !aplicar(nuevos)) return false;
  lista = { anio, editando: false };
  listaPendiente = lista;
  const vista = `consultar/${persona.id}`;
  irA(vista, mensaje, cambio ? () => restaurar(anteriores, vista) : undefined);
  return true;
}

// ---- Consultas que llegan solas desde la extensión del navegador ----

let conectada = false;           // ¿la extensión respondió en esta pestaña?
const esCelular = /Android|iPhone|iPad/i.test(navigator.userAgent);
const textoConexion = () => (conectada
  ? "✅ Extensión conectada: los meses se actualizan solos."
  : "⚠️ Extensión no conectada: los meses no se actualizarán solos en este navegador. Si ya la instalaste, recarga esta página.");

const consultas = new Map();     // las que faltan procesar, por id
const consultasVistas = new Set();

function terminarConsulta(id) {
  consultas.delete(id);
  window.postMessage({ tipo: "pagos-ruc/recibida", id }, location.origin);
}

window.addEventListener("message", (evento) => {
  if (evento.source !== window || evento.origin !== location.origin) return;
  const { tipo, id, texto } = evento.data ?? {};
  if (tipo === "pagos-ruc/conectada") {
    conectada = true;
    document.getElementById("conexion")?.replaceChildren(textoConexion());
  }
  if (tipo !== "pagos-ruc/consulta" || typeof id !== "string" || typeof texto !== "string") return;
  if (consultasVistas.has(id)) return;
  consultasVistas.add(id);
  const resultado = leerResultado(texto);
  if (!resultado || resultado.ultimoDigito === null) return terminarConsulta(id);
  consultas.set(id, resultado);
  procesarConsultas();
});

// Espera si la persona está escribiendo en un formulario: se hace al salir de él.
function procesarConsultas() {
  const [siguiente] = consultas;
  if (!datos || !siguiente) return;
  if (esFormulario()) {
    avisar("Llegó una consulta de SUNAT. Se guardará cuando termines o salgas de aquí.");
    return;
  }
  const [id, resultado] = siguiente;
  const digito = Number(resultado.ultimoDigito);
  const iguales = datos.personas.filter((p) => p.digitoRuc === digito);
  const dudosas = datos.personas.filter((p) => p.digitoRuc === digito || p.digitoRuc === null);
  // Si no coincide con nadie, puede que el dígito de Ajustes esté mal: se puede corregir aquí.
  const posibles = dudosas.length ? dudosas : datos.personas;
  // Solo es automático si no hay duda de quién es el RUC.
  if (iguales.length === 1 && posibles.length === 1) {
    actualizarSolo(id, resultado, iguales[0]);
    return;
  }
  avisar(`Llegó una consulta de SUNAT de un RUC terminado en ${digito}. ¿De quién es? ` + (dudosas.length
    ? "Para que no vuelva a preguntar, completa en Ajustes el dígito de los dos."
    : "Ese dígito no está en Ajustes. Al elegir, se corregirá el de esa persona."));
  aviso.append(
    ...posibles.map((p) => boton(p.nombre, () => actualizarSolo(id, resultado, p))),
    boton("Ignorar", () => {
      terminarConsulta(id);
      avisar("");
      procesarConsultas();
    }));
}

// ¿El primer mes ya salió de una consulta? Las versiones anteriores no lo anotaban,
// pero sus pagos leídos en SUNAT llevan el número de orden.
const vieneDeConsulta = (persona) => persona.desdeConsulta ??
  datos.pagos.some((p) => p.personaId === persona.id && /^Orden \d/.test(p.operacion));

// La primera consulta decide desde qué mes se cuenta. Las siguientes solo pueden agregar
// meses anteriores: así, consultar un solo mes no esconde una deuda que ya se conocía.
function anotarRevisados(persona, desde, hasta) {
  if (vieneDeConsulta(persona)) {
    return { ...marcarRevisados(persona, desde, hasta), desdeConsulta: true };
  }
  const { sinRevisar, ...resto } = persona;
  let nueva = marcarRevisados({ ...resto, desde: hoyLima().slice(0, 7) }, desde, hasta);
  // Los meses que la persona marcó como no pagados se siguen contando.
  for (const { personaId, periodo } of datos.corregidos ?? []) {
    if (personaId === persona.id) nueva = marcarRevisados(nueva, periodo, periodo);
  }
  return { ...nueva, desdeConsulta: true };
}

function actualizarSolo(id, resultado, guardada) {
  let persona = { ...guardada, digitoRuc: Number(resultado.ultimoDigito) };
  const meses = analizar(resultado, persona, datos.pagos, hoyLima());
  if (esCompleto(resultado) && meses.length) {
    persona = anotarRevisados(persona, meses[0].periodo, meses.at(-1).periodo);
  }
  // Lo que no se pudo leer bien no cuenta como faltante: queda sin revisar.
  const dudosos = meses.filter((m) => m.tipo === "incompleto" && !m.anotado);
  if (dudosos.length) {
    const sinRevisar = new Set([...(persona.sinRevisar ?? []), ...dudosos.map((m) => m.periodo)]);
    persona = { ...persona, sinRevisar: [...sinRevisar].sort() };
  }
  const vencidos = meses.filter((m) => m.estado === "vencido" && !m.anotado && !dudosos.includes(m));
  const nuevos = meses.filter((m) => m.tipo === "pagado" && !m.anotado);
  const corregidos = nuevos.filter((m) => fueCorregido(datos, persona.id, m.periodo));
  const soloEnApp = meses.filter((m) => !["pagado", "incompleto"].includes(m.tipo) && m.anotado);

  const partes = [`Consulta de SUNAT de ${persona.nombre}:`];
  partes.push(nuevos.length ? `se marcó como pagado ${listaMeses(nuevos)}.` : "no hay pagos nuevos.");
  if (vencidos.length) partes.push(`Falta pagar ${listaMeses(vencidos)}.`);
  if (soloEnApp.length) partes.push(`⚠️ SUNAT no muestra el pago de ${listaMeses(soloEnApp)}, que aquí figura como pagado.`);
  if (corregidos.length) partes.push(`Habías quitado la marca de ${listaMeses(corregidos)}, pero SUNAT muestra el pago.`);
  if (dudosos.length) partes.push(`⚠️ SUNAT muestra ${listaMeses(dudosos)}, pero no se pudo leer bien. Revísalo ahí y márcalo con Editar.`);
  if (resultado.cortado) partes.push("⚠️ La copia está cortada, así que no sabemos qué meses faltan. Toca \"Seleccionar todo\" y copia otra vez.");
  if (resultado.variasPaginas) partes.push("⚠️ El resultado tiene varias páginas. Busca menos meses por vez para no dejar ninguno fuera.");
  if (!resultado.incluyeFormulario) partes.push("⚠️ Buscaste otro formulario. Elige el 1611.");

  const ultimo = meses.at(-1)?.periodo ?? hoyLima();
  // Solo se da por recibida si se pudo guardar.
  consultas.delete(id);
  if (pasarConsulta(persona, nuevos, ultimo.slice(0, 4), partes.join(" "))) terminarConsulta(id);
}

function borrarPago(persona, periodo) {
  const detalle = `${nombrePeriodo(periodo)} de ${persona.nombre}`;
  if (!confirm(`¿Borrar el pago de ${detalle}? El mes volverá a aparecer como no pagado.`)) return;
  const anterior = buscarPago(datos, persona.id, periodo);
  if (!aplicar(corregirNoPagado(datos, persona.id, periodo))) return;
  irA("historial", `Borrado: ${detalle}.`, () => deshacerPago(persona.id, periodo, anterior));
}

function filaHistorial(persona, mes) {
  const fila = crear("li", {},
    crear("div", { class: "fila" },
      crear("strong", {}, nombrePeriodo(mes.periodo)), etiquetaEstado(mes.estado)));
  if (mes.estado !== "pagado") {
    fila.append(
      crear("p", {}, mes.vence ? `${textoDias(mes)} (${fechaCorta(mes.vence)})` : textoDias(mes)),
      botonesPago(persona, mes.periodo));
    return fila;
  }
  const pago = buscarPago(datos, persona.id, mes.periodo);
  const detalle = `${nombrePeriodo(mes.periodo)} de ${persona.nombre}`;
  fila.append(crear("p", {}, textoPagado(pago.fechaPago)));
  if (pago.monto !== null) fila.append(crear("p", {}, `Monto: S/ ${pago.monto.toFixed(2)}`));
  if (pago.operacion) fila.append(crear("p", { class: "largo" }, `Operación: ${pago.operacion}`));
  fila.append(crear("div", { class: "fila" },
    crear("a", {
      class: "boton", href: `#pague/${persona.id}/${mes.periodo}`, "aria-label": `Editar ${detalle}`
    }, "Editar"),
    boton("Borrar", () => borrarPago(persona, mes.periodo),
      { class: "boton peligro", "aria-label": `Borrar ${detalle}` })));
  return fila;
}

function verHistorial(hoy) {
  const porPersona = datos.personas.map((persona) =>
    ({ persona, meses: periodosHistorial(persona, datos.pagos, hoy) }));
  const anios = [...new Set(porPersona.flatMap(({ meses }) =>
    meses.map((m) => m.periodo.slice(0, 4))))].sort().reverse();
  if (!anios.includes(filtro.anio)) filtro.anio = "";

  const lista = crear("div", {});
  const pintar = () => lista.replaceChildren(...porPersona
    .filter(({ persona }) => !filtro.persona || persona.id === filtro.persona)
    .map(({ persona, meses }) => {
      if (persona.digitoRuc === null) return faltaDigito(persona);
      const visibles = meses.filter((m) => m.periodo.startsWith(filtro.anio));
      return crear("section", { class: "tarjeta" },
        tituloPersona(persona),
        visibles.length
          ? crear("ul", { class: "meses" }, ...visibles.map((m) => filaHistorial(persona, m)))
          : crear("p", {}, "No hay meses en este año."));
    }));

  const selector = (id, texto, clave, lineas) => {
    const el = crear("select", { id }, ...opciones(lineas, filtro[clave]));
    el.addEventListener("change", () => {
      filtro[clave] = el.value;
      pintar();
    });
    return crear("div", {}, crear("label", { for: id }, texto), el);
  };

  pintar();
  return [
    crear("h1", { tabindex: "-1" }, "Historial"),
    crear("div", { class: "fila filtros" },
      selector("filtro-persona", "Persona", "persona",
        [["", "Todos"], ...datos.personas.map((p) => [p.id, p.nombre])]),
      selector("filtro-anio", "Año", "anio", [["", "Todos"], ...anios.map((a) => [a, a])])),
    lista
  ];
}

function opciones(lista, elegido) {
  return lista.map(([valor, texto]) =>
    crear("option", { value: valor, selected: valor === elegido }, texto));
}

function camposPersona(persona) {
  const digitos = [["", "Elegir"], ...Array.from({ length: 10 }, (_, i) => [String(i), String(i)])];
  const { id } = persona;

  return crear("fieldset", { class: "tarjeta" },
    crear("legend", {}, persona.nombre),
    crear("label", { for: `${id}-nombre` }, "Nombre"),
    crear("input", {
      id: `${id}-nombre`, name: `${id}-nombre`, value: persona.nombre,
      required: true, maxlength: "30", autocomplete: "off"
    }),
    crear("label", { for: `${id}-digito` }, "Último dígito del RUC"),
    crear("select", { id: `${id}-digito`, name: `${id}-digito` },
      ...opciones(digitos, persona.digitoRuc === null ? "" : String(persona.digitoRuc))),
    ...inicioDesdeConsulta(persona));
}

// El primer mes no se escribe: sale de lo que se consultó en SUNAT.
function inicioDesdeConsulta(persona) {
  if (!vieneDeConsulta(persona)) {
    return [crear("p", { class: "suave" }, "El primer mes se completará solo con tu próxima consulta en SUNAT.")];
  }
  const texto = crear("p", { role: "status" },
    `Meses revisados desde ${nombrePeriodo(persona.desde)}, según tu consulta en SUNAT.`);
  const cambiar = boton("Empezar desde otro mes", () => {
    if (!aplicar(cambiarPersona(datos, persona.id, (p) => ({ ...p, desdeConsulta: false })))) return;
    texto.textContent = "Listo. Haz una consulta en SUNAT y elige en \"Desde\" el mes en que quieres empezar.";
    cambiar.remove();
  }, { "aria-label": `Empezar desde otro mes con ${persona.nombre}` });
  return [texto, cambiar];
}

function verAjustes() {
  const formulario = crear("form", {},
    ...datos.personas.map((p) => camposPersona(p)),
    crear("button", { class: "boton principal", type: "submit" }, "Guardar"));
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    guardarAjustes(new FormData(formulario));
  });
  return [
    crear("h1", { tabindex: "-1" }, "Ajustes"),
    crear("p", { class: "suave" }, "Solo el último dígito. No escribas el RUC completo ni claves."),
    formulario,
    seccionCalendario(),
    seccionCopia()
  ];
}

function descargar(nombre, tipo, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  const enlace = crear("a", { href: url, download: nombre });
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function seccionCalendario() {
  const hoy = hoyLima();
  const esAndroid = /Android/i.test(navigator.userAgent);
  const proximos = datos.personas.map((persona) => ({
    persona, mes: persona.digitoRuc === null ? null : proximoPago(persona, datos.pagos, hoy)
  }));
  const seccion = crear("section", { class: "tarjeta" },
    crear("h2", {}, "Recordatorio"),
    crear("p", { class: "suave" }, "Solo los próximos pagos, no los vencidos. Te avisa 7 días y 1 día antes."),
    crear("ul", { class: "meses" }, ...proximos.map(({ persona, mes }) => {
      const fila = crear("li", {}, crear("strong", {}, persona.nombre));
      if (!mes) {
        fila.append(crear("p", {}, persona.digitoRuc === null
          ? "Falta elegir el último dígito de su RUC."
          : "No hay un próximo pago con fecha conocida."));
        return fila;
      }
      fila.append(crear("p", {}, `${nombrePeriodo(mes.periodo)}: vence el ${fechaCorta(mes.vence)}. ${textoDias(mes)}.`));
      const enlace = esAndroid && enlaceCalendario(persona, mes);
      if (enlace) {
        const el = enlaceExterno("Agregar a mi calendario", enlace, "boton principal");
        el.setAttribute("aria-label", `Agregar a mi calendario el pago de ${persona.nombre}`);
        fila.append(el);
      }
      return fila;
    })));
  // En iPhone y en la computadora, un solo archivo lleva los avisos de los dos.
  if (!esAndroid && proximos.some(({ mes }) => mes)) {
    seccion.append(
      boton("Agregar a mi calendario", descargarRecordatorio, { class: "boton principal" }),
      crear("p", { class: "suave" }, "Se descarga un archivo: ábrelo y guarda los avisos."));
  }
  if (esCelular) {
    seccion.append(crear("details", {},
      crear("summary", {}, "Verlo en la pantalla de inicio (widget)"),
      crear("p", {}, "Después de agregarlo, mantén el dedo en un espacio vacío de la pantalla de inicio y agrega el widget de tu calendario. Ahí saldrán los avisos.")));
  }
  return seccion;
}

function descargarRecordatorio() {
  if (datos.personas.every((p) => p.digitoRuc === null)) {
    avisar("Primero elige el último dígito del RUC y toca Guardar.");
    return;
  }
  const avisos = avisosPendientes(datos.personas, datos.pagos, hoyLima());
  if (!avisos.length) {
    avisar("No hay avisos por crear: no quedan vencimientos próximos con fecha conocida.");
    return;
  }
  descargar("recordatorio-pagos-ruc.ics", "text/calendar;charset=utf-8", crearICS(avisos));
  const sinDigito = datos.personas.filter((p) => p.digitoRuc === null).map((p) => p.nombre);
  avisar(`Recordatorio creado con ${cuantos(avisos.length, "aviso", "avisos")}.` +
    (sinDigito.length ? ` No incluye a ${sinDigito.join(" ni a ")}: falta el dígito del RUC.` : ""));
}

function seccionCopia() {
  const archivo = crear("input", { type: "file", accept: ".json,application/json", hidden: true });
  archivo.addEventListener("change", async () => {
    const elegido = archivo.files[0];
    if (elegido) await importarCopia(elegido);
    archivo.value = "";
  });
  return crear("section", { class: "tarjeta" },
    crear("h2", {}, "Copia de los datos"),
    crear("p", {}, "Guarda una copia por si cambias de celular o se borra el navegador."),
    boton("Exportar copia", exportarCopia),
    boton("Importar copia", () => archivo.click()),
    archivo);
}

function exportarCopia() {
  descargar(`pagos-ruc-${hoyLima()}.json`, "application/json", JSON.stringify(datos, null, 2));
  avisar("Copia creada. Búscala en tus descargas.");
}

async function importarCopia(archivo) {
  let copia = null;
  try {
    if (archivo.size <= 1000000) copia = leerCopia(await archivo.text());
  } catch { /* un archivo que no se puede leer se trata como no válido */ }
  if (!copia) {
    avisar("Ese archivo no es una copia válida de esta app. No se cambió nada.");
    return;
  }
  const nombres = copia.personas.map((p) => p.nombre).join(", ");
  if (!confirm(`La copia tiene ${cuantos(copia.pagos.length, "pago", "pagos")} de: ${nombres}. ` +
    `Reemplazará todo lo que hay ahora (${cuantos(datos.pagos.length, "pago", "pagos")}). ¿Continuar?`)) return;

  const anteriores = datos;
  if (!aplicar(copia)) return;
  filtro.persona = "";
  irA("inicio", "Copia importada.", () => {
    if (!aplicar(anteriores)) return;
    irA("inicio", "Listo, se deshizo el cambio.");
  });
}

function guardarAjustes(campos) {
  const nuevos = {
    ...datos,
    personas: datos.personas.map((p) => {
      const digito = campos.get(`${p.id}-digito`);
      return {
        ...p,
        nombre: campos.get(`${p.id}-nombre`).trim() || p.nombre,
        digitoRuc: digito === "" ? null : Number(digito)
      };
    })
  };
  if (aplicar(nuevos)) irA("inicio", "Ajustes guardados.");
}

const VISTAS = {
  inicio: verInicio, faltan: verFaltan, historial: verHistorial, ajustes: verAjustes
};
// Pantallas de un mes concreto: #pagar/papa/2026-12
const VISTAS_MES = { pagar: verPagar, pague: verPague };
// Pantallas de una persona: #consultar/papa
const VISTAS_PERSONA = { consultar: verConsultar, preguntar: verPreguntar };

function rutaActual() {
  const [nombre, personaId, periodo] = location.hash.slice(1).split("/");
  if (Object.hasOwn(VISTAS, nombre)) return { nombre, ver: VISTAS[nombre], datosRuta: [] };
  const persona = datos.personas.find((p) => p.id === personaId);
  if (Object.hasOwn(VISTAS_PERSONA, nombre) && persona) {
    return { nombre, ver: VISTAS_PERSONA[nombre], datosRuta: [persona] };
  }
  if (Object.hasOwn(VISTAS_MES, nombre) && persona && esPeriodo(periodo)) {
    return { nombre, ver: VISTAS_MES[nombre], datosRuta: [persona, periodo] };
  }
  return { nombre: "inicio", ver: verInicio, datosRuta: [] };
}

// Enlace #activar-ia=CLAVE: guarda la clave en este navegador y la quita de la dirección.
function activarDesdeEnlace() {
  const clave = location.hash.match(/^#activar-ia=(.+)$/)?.[1];
  if (!clave) return;
  history.replaceState(null, "", "#inicio");
  if (leerClave()) avisoPendiente = ["La IA ya estaba activada en este navegador. No se cambió nada."];
  else if (!pareceClave(clave)) avisoPendiente = ["El enlace para activar la IA no es válido."];
  else {
    guardarClave(clave);
    avisoPendiente = ["IA activada en este navegador. Toca Preguntar para usarla."];
  }
}

// Pantallas donde volver a dibujar borraría lo que la persona está escribiendo.
const esFormulario = () => {
  const { nombre } = rutaActual();
  return ["ajustes", "pague", "preguntar"].includes(nombre) || (nombre === "consultar" && lista.editando);
};

function mostrar() {
  const { nombre, ver, datosRuta } = rutaActual();
  if (["inicio", "faltan", "historial"].includes(nombre)) origen = nombre;
  contenido.replaceChildren(...ver(hoyLima(), ...datosRuta));
  for (const enlace of document.querySelectorAll("nav a")) {
    if (enlace.hash === `#${nombre}`) enlace.setAttribute("aria-current", "page");
    else enlace.removeAttribute("aria-current");
  }
}

// Vuelve a dibujar la misma pantalla sin perder el lugar.
function refrescar() {
  const alto = window.scrollY;
  mostrar();
  contenido.querySelector("h1").focus({ preventScroll: true });
  window.scrollTo(0, alto);
}

window.addEventListener("hashchange", () => {
  activarDesdeEnlace();
  lista = listaPendiente ?? { anio: null, editando: false };
  listaPendiente = null;
  avisar(...(avisoPendiente ?? [""]));
  avisoPendiente = null;
  mostrar();
  window.scrollTo(0, 0);
  contenido.querySelector("h1").focus({ preventScroll: true });
  if (aviso.hidden) procesarConsultas();
});

// Al volver a la app puede ser otro día.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && datos && !esFormulario()) mostrar();
});

// Si la app está abierta en otra pestaña, se usan los datos más recientes.
window.addEventListener("storage", () => {
  if (!datos) return;
  datos = leer().datos;
  if (!esFormulario()) mostrar();
});

try {
  const lectura = leer();
  datos = lectura.datos;
  if (lectura.danados) {
    avisar("No se pudieron leer los datos guardados. Se guardó una copia aparte y se empezó de nuevo.");
  }
  activarDesdeEnlace();
  if (avisoPendiente) avisar(...avisoPendiente);
  avisoPendiente = null;
  mostrar();
  window.postMessage({ tipo: "pagos-ruc/lista" }, location.origin);
} catch {
  avisar("Este navegador no permite guardar datos. Prueba fuera del modo privado.");
}

// Instalada en el celular: pide que no se borren los pagos ni la clave de la IA si falta espacio.
if (matchMedia("(display-mode: standalone)").matches) {
  navigator.storage?.persist?.().catch(() => {});
}

// Sin internet e instalable, solo en la versión publicada. En la computadora de desarrollo
// no se usa, porque Live Server comparte la dirección con otros proyectos.
if (location.protocol === "https:" && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
