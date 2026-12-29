// Interfaz y eventos.
import {
  leer, leerCopia, guardar, esPeriodo, buscarPago, conPago, sinPago,
  corregirNoPagado, fueCorregido
} from "./almacenamiento.js";
import { SUNAT_URL, SUNAT_URL_CONSULTA, PASOS, AYUDA_FORMULARIO } from "./config.js";
import {
  MESES, cuantos, hoyLima, nombrePeriodo, fechaCorta, fechaLarga, estadoPeriodo,
  estaActivo, inicioDe, marcarRevisados, periodosDe, periodosHistorial, mesesQueFaltan
} from "./fechas.js";
import {
  leerResultado, analizar, esCompleto, detalleMes, listaMeses
} from "./consulta.js";
import { preguntasFrecuentes } from "./preguntas.js";
import {
  avisosPendientes, crearICS, enlaceCalendario, proximoPago, resumenWidget
} from "./recordatorio.js";
import { android, URL_APK } from "./android.js";

const SIMBOLO = { "pagado": "✓", "vencido": "!", "por-vencer": "…", "al-dia": "…", "sin-fecha": "?" };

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
  actualizarWidget();
  return true;
}

function actualizarWidget() {
  android?.actualizarWidget(JSON.stringify(resumenWidget(datos.personas, datos.pagos, hoyLima())));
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

function botonesPago(persona, periodo) {
  const ruta = `${persona.id}/${periodo}`;
  const detalle = `${nombrePeriodo(periodo)} de ${persona.nombre}`;
  return crear("div", { class: "fila" },
    crear("a", { class: "boton principal", href: `#pagar/${ruta}`, "aria-label": `Pagar ${detalle}` }, "Pagar"),
    crear("a", { class: "boton", href: `#pague/${ruta}`, "aria-label": `Ya pagué ${detalle}` }, "Ya pagué"));
}

function tituloPersona(persona) {
  return crear("div", { class: "persona" },
    crear("span", { class: "inicial", "aria-hidden": "true" }, [...persona.nombre][0].toUpperCase()),
    crear("h2", {}, persona.nombre));
}

function accesos(persona) {
  return crear("div", { class: "fila accesos" },
    crear("a", { class: "boton sereno", href: `#consultar/${persona.id}`, "aria-label": `Ver los meses de ${persona.nombre}` }, "Ver meses"),
    crear("a", { class: "boton sereno", href: `#preguntar/${persona.id}`, "aria-label": `Preguntas sobre el RUC de ${persona.nombre}` }, "Preguntas"));
}

function faltaDigito(persona) {
  return crear("section", { class: "tarjeta" },
    tituloPersona(persona),
    crear("p", {}, "Falta indicar el último dígito del RUC para saber las fechas."),
    crear("a", { class: "boton principal", href: "#ajustes" }, "Completar en Ajustes"),
    accesos(persona));
}

const textoPagado = (fecha) =>
  (fecha ? `Pagado el ${fechaCorta(fecha)}` : "Pagado (sin fecha anotada)");

function restaurar(anteriores, vista) {
  if (aplicar(anteriores)) irA(vista, "Listo, se deshizo el cambio.");
}

// Cómo está la persona, en una frase grande y otra de detalle.
function situacion(persona, mes, vencidos) {
  const nombre = nombrePeriodo(mes.periodo);
  if (mes.estado === "pagado") {
    return ["Todo pagado", `${nombre}: ${textoPagado(buscarPago(datos, persona.id, mes.periodo).fechaPago)}.`];
  }
  if (mes.estado === "vencido") {
    return vencidos.length === 1
      ? [`Debe ${nombre}`, `${textoDias(mes)}, el ${fechaCorta(mes.vence)}.`]
      : [`Debe ${vencidos.length} meses`, `El más antiguo es ${nombre}. ${textoDias(mes)}.`];
  }
  if (mes.estado === "sin-fecha") return [`Falta ${nombre}`, textoDias(mes)];
  const plazo = mes.dias === 0 ? "Vence hoy." : `${textoDias(mes)}: vence el ${fechaCorta(mes.vence)}.`;
  return mes.estado === "por-vencer"
    ? [`Toca pagar ${nombre}`, plazo]
    : ["Está al día", `Próximo pago: ${nombre}. ${plazo}`];
}

function tarjetaInicio(persona, hoy) {
  if (persona.digitoRuc === null) return faltaDigito(persona);
  const { vencidos } = mesesQueFaltan(persona, datos.pagos, hoy);
  const periodos = periodosDe(persona, datos.pagos, hoy);
  const mes = periodos.find((p) => p.estado !== "pagado") ?? periodos.at(-1);
  const [titulo, detalle] = situacion(persona, mes, vencidos);
  const ruta = `${persona.id}/${mes.periodo}`;

  const tarjeta = crear("section", { class: "tarjeta" },
    tituloPersona(persona),
    crear("div", { class: `situacion ${mes.estado}` },
      crear("p", { class: "grande" }, titulo),
      crear("p", {}, detalle)));
  if (mes.estado !== "pagado") {
    const de = `${nombrePeriodo(mes.periodo)} de ${persona.nombre}`;
    tarjeta.append(
      crear("a", { class: "boton principal", href: `#pagar/${ruta}`, "aria-label": `Pagar ${de}` },
        `Pagar ${nombrePeriodo(mes.periodo)}`),
      crear("a", { class: "boton", href: `#pague/${ruta}`, "aria-label": `Ya pagué ${de}` }, "Ya lo pagué"));
  }
  tarjeta.append(accesos(persona));
  return tarjeta;
}

function verInicio(hoy) {
  return [
    crear("h1", { tabindex: "-1" }, "Pagos RUC"),
    crear("p", { class: "suave" }, `Hoy es ${fechaLarga(hoy)}`),
    ...datos.personas.map((p) => tarjetaInicio(p, hoy))
  ];
}

// Un mes en una línea. Al tocarlo se abren sus opciones.
function filaMes(mes, texto, ...opcionesMes) {
  return crear("li", {},
    crear("details", { class: "mes" },
      crear("summary", {},
        crear("span", { class: `punto ${mes.estado}`, "aria-hidden": "true" }, SIMBOLO[mes.estado]),
        crear("span", { class: "mes-texto" },
          crear("strong", {}, nombrePeriodo(mes.periodo)),
          crear("span", {}, texto))),
      ...opcionesMes));
}

const textoPlazo = (mes) => (mes.vence ? `${textoDias(mes)} (${fechaCorta(mes.vence)})` : textoDias(mes));

function grupoMeses(titulo, persona, meses) {
  if (!meses.length) return [];
  return [
    crear("h3", {}, titulo),
    crear("ul", { class: "meses filas" }, ...meses.map((mes) =>
      filaMes(mes, textoPlazo(mes), botonesPago(persona, mes.periodo))))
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
    crear("p", { class: "suave" }, `Revisado desde ${nombrePeriodo(inicioDe(persona))}`),
    ...grupoMeses("Vencidos", persona, vencidos),
    ...grupoMeses("Sin fecha conocida", persona, sinFecha),
    ...grupoMeses("Todavía a tiempo", persona, aTiempo));
}

function verFaltan(hoy) {
  return [
    crear("h1", { tabindex: "-1" }, "Pagos que faltan"),
    crear("p", { class: "suave" }, "Toca un mes para pagarlo o anotarlo."),
    ...datos.personas.map((p) => tarjetaFaltan(p, hoy)),
    crear("p", { class: "suave" }, "Según lo anotado en esta app.")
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
    crear("p", {}, textoPlazo(mes)),
    pregunta,
    crear("section", { class: "tarjeta" },
      crear("h2", {}, "Qué hacer en SUNAT"),
      crear("ol", { class: "pasos" }, ...PASOS.map((paso) => crear("li", {}, paso))),
      crear("details", {},
        crear("summary", {}, "¿No sale el formulario 1611?"),
        crear("p", {}, `${AYUDA_FORMULARIO} Estos pasos son para el Nuevo RUS: en otro régimen cambian.`))),
    abrir,
    crear("p", { class: "suave" }, "Escribe la clave solo en la página de SUNAT, nunca en esta app."),
    crear("a", { class: "boton", href: `#${origen}` }, "Volver")
  ];
}

function verPague(hoy, persona, periodo) {
  const pago = buscarPago(datos, persona.id, periodo);
  const formulario = crear("form", { class: "tarjeta" },
    crear("label", { for: "fecha" }, "¿Qué día se pagó?"),
    crear("input", {
      id: "fecha", name: "fecha", type: "date", required: true,
      min: "2000-01-01", max: hoy, value: pago ? pago.fechaPago ?? "" : hoy
    }),
    crear("details", { open: Boolean(pago?.monto || pago?.operacion) },
      crear("summary", {}, "Agregar monto y operación (opcional)"),
      crear("label", { for: "monto" }, "Monto en soles"),
      crear("input", {
        id: "monto", name: "monto", type: "number", inputmode: "decimal",
        min: "0", step: "0.01", value: pago?.monto ?? ""
      }),
      crear("label", { for: "operacion" }, "Número de operación"),
      crear("input", {
        id: "operacion", name: "operacion", maxlength: "30", autocomplete: "off",
        value: pago?.operacion ?? ""
      }),
      crear("p", { class: "suave" }, "No escribas claves ni números de tarjeta.")),
    crear("button", { class: "boton principal", type: "submit" }, "Guardar"),
    crear("a", { class: "boton", href: `#${origen}` }, "Cancelar"));

  formulario.addEventListener("invalid", (evento) => {
    const bloque = evento.target.closest("details");
    if (bloque) bloque.open = true;
  }, true);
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
    crear("p", { class: "suave" }, "Esto solo lo anota en la app. No paga en SUNAT."),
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

// Los meses de un año, también los que la app todavía no controla.
function mesesDelAnio(persona, anio, hoy) {
  const conocidos = new Map(
    periodosHistorial(persona, datos.pagos, hoy).map((m) => [m.periodo, m]));
  return MESES.map((nombre, i) => {
    const periodo = `${anio}-${String(i + 1).padStart(2, "0")}`;
    const estado = periodo > hoy.slice(0, 7) ? "futuro" : "sin-revisar";
    return { periodo, estado, ...conocidos.get(periodo), nombre };
  }).filter((mes) => estaActivo(persona, mes.periodo));
}

function seccionLista(persona, hoy) {
  const anios = [...new Set([
    ...ANIOS_LISTA, hoy.slice(0, 4),
    ...periodosHistorial(persona, datos.pagos, hoy).map((m) => m.periodo.slice(0, 4))
  ])].filter((anio) => estaActivo(persona, `${anio}-12`)).sort();
  const seccion = crear("section", { class: "tarjeta" });

  const pintar = (enfocar) => {
    seccion.replaceChildren(
      crear("h2", {}, "Meses pagados"),
      crear("p", { class: "suave" }, "Elige un año para ver sus meses."),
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
  else irA(vista, "Cambios guardados.", () => restaurar(anteriores, vista));
  if (consultas.size) procesarConsultas();
}

function cambiarPersona(origenDatos, personaId, cambio) {
  return {
    ...origenDatos,
    personas: origenDatos.personas.map((p) => (p.id === personaId ? cambio(p) : p))
  };
}

function verPreguntar(hoy, persona) {
  return [
    crear("h1", { tabindex: "-1" }, `Preguntas sobre el RUC de ${persona.nombre}`),
    crear("p", { class: "suave" }, "Toca una pregunta para ver la respuesta."),
    crear("section", { class: "tarjeta" },
      ...preguntasFrecuentes(persona, datos.pagos, hoy).map(([pregunta, respuesta]) =>
        crear("details", { class: "pregunta" },
          crear("summary", {}, pregunta), crear("p", {}, respuesta)))),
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
    crear("li", {}, "Mantén el dedo sobre el resultado. Toca \"Seleccionar todo\" y \"Copiar\"."),
    crear("li", {}, "Vuelve aquí. Si los meses no se actualizan solos, toca el botón.",
      boton("Pegar resultado de SUNAT", async () => {
        let texto;
        try {
          texto = android ? android.leerCopiado() : await navigator.clipboard.readText();
        } catch {
          // Sin permiso para leer lo copiado, se pega a mano.
          manual.hidden = false;
          campo.focus();
          return;
        }
        recibirPegado(texto);
      }),
      manual)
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
  if (!esCelular || leyendo || !datos || document.hidden || !(android || document.hasFocus())) return;
  if (!(Date.now() - Number(sessionStorage.getItem(MARCA_SUNAT)) < PLAZO_SUNAT)) return;
  leyendo = true;
  try {
    if (!android) {
      const permiso = await navigator.permissions.query({ name: "clipboard-read" });
      if (permiso.state !== "granted") return;
    }
    const texto = android ? android.leerCopiado() : await navigator.clipboard.readText();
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
  const ayuda = "En el menú de SUNAT, busca \"Consulta general\"." +
    (esCelular ? "" : " El panel \"Analizar a detalle\" necesita la extensión y solo sale en la computadora.");
  return [
    crear("h1", { tabindex: "-1" }, `Meses de ${persona.nombre}`),
    seccionLista(persona, hoy),
    crear("section", { class: "tarjeta" },
      crear("h2", {}, "Actualizar con SUNAT"),
      crear("ol", { class: "pasos" },
        crear("li", {}, "Abre la consulta e inicia sesión.", enlaceConsulta()),
        crear("li", {}, "Elige el formulario 1611, el primer y el último mes, y \"mayor o igual a cero\". Toca \"Buscar\"."),
        ...(esCelular ? pasosPegar() : [crear("li", {}, "Toca \"Analizar a detalle\".",
          crear("p", { id: "conexion", class: "suave" }, textoConexion()))])),
      crear("details", {}, crear("summary", {}, "¿No encuentras la consulta?"), crear("p", {}, ayuda))),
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
  const meses = analizar(resultado, persona, datos.pagos, hoyLima())
    .filter((m) => estaActivo(persona, m.periodo));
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
  if (mes.estado !== "pagado") return filaMes(mes, textoPlazo(mes), botonesPago(persona, mes.periodo));
  const pago = buscarPago(datos, persona.id, mes.periodo);
  const detalle = `${nombrePeriodo(mes.periodo)} de ${persona.nombre}`;
  const monto = pago.monto === null ? "" : ` · S/\u00a0${pago.monto.toFixed(2)}`;
  return filaMes(mes, textoPagado(pago.fechaPago) + monto,
    ...(pago.operacion ? [crear("p", { class: "largo" }, `Operación: ${pago.operacion}`)] : []),
    crear("div", { class: "fila" },
      crear("a", {
        class: "boton", href: `#pague/${persona.id}/${mes.periodo}`, "aria-label": `Editar ${detalle}`
      }, "Editar"),
      boton("Borrar", () => borrarPago(persona, mes.periodo),
        { class: "boton peligro", "aria-label": `Borrar ${detalle}` })));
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
          ? crear("ul", { class: "meses filas" }, ...visibles.map((m) => filaHistorial(persona, m)))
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
    crear("p", { class: "suave" }, "Toca un mes para ver más."),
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
    seccionActivacion(persona.id));
}

// El primer mes no se escribe: sale de lo que se consultó en SUNAT.
const textoInicio = (persona) => (vieneDeConsulta(persona)
  ? `Meses revisados desde ${nombrePeriodo(inicioDe(persona))}, según tu consulta en SUNAT.`
  : "Los meses se completarán con tu próxima consulta en SUNAT.");

// Mes en que se activó el RUC. Se guarda al momento, sin tocar lo que se esté escribiendo en Ajustes.
function seccionActivacion(personaId) {
  const caja = crear("div", { class: "activacion" });
  const pintar = (mensaje = "", abierto = false) => {
    const persona = datos.personas.find((p) => p.id === personaId);
    const { activacion } = persona;
    const guardarMes = (valor, texto) => {
      const cambio = ({ activacion: _, ...resto }) => (valor ? { ...resto, activacion: valor } : resto);
      if (aplicar(cambiarPersona(datos, personaId, cambio))) pintar(texto);
    };
    const abrir = boton(activacion ? `Mes de activación: ${nombrePeriodo(activacion)}` : "Poner mes de activación",
      () => pintar("", !abierto), { class: "boton sereno", "aria-expanded": String(abierto) });
    caja.replaceChildren(
      crear("p", { class: "suave" }, textoInicio(persona)),
      abrir,
      ...(abierto ? [editor(persona, guardarMes)] : []),
      crear("p", { role: "status", class: "bien" }, mensaje));
    if (abierto) caja.querySelector("select").focus();
    else if (mensaje) abrir.focus();
  };

  const editor = (persona, guardarMes) => {
    const actual = hoyLima().slice(0, 7);
    const [anio, mes] = (persona.activacion ?? actual).split("-");
    const anios = [];
    for (let a = Number(actual.slice(0, 4)); a >= 2010; a--) anios.push([String(a), String(a)]);
    const elMes = crear("select", { "aria-label": `Mes de activación de ${persona.nombre}` },
      ...opciones(MESES.map((nombre, i) => [String(i + 1).padStart(2, "0"), nombre]), mes));
    const elAnio = crear("select", { "aria-label": `Año de activación de ${persona.nombre}` }, ...opciones(anios, anio));
    const error = crear("p", { class: "deuda", role: "alert" });
    return crear("div", {},
      crear("p", {}, "¿Qué mes se activó el RUC? Los meses anteriores dejarán de salir."),
      crear("div", { class: "fila" }, elMes, elAnio),
      error,
      boton("Guardar mes", () => {
        const elegido = `${elAnio.value}-${elMes.value}`;
        if (elegido > actual) error.textContent = "Ese mes todavía no llega.";
        else guardarMes(elegido, `Listo. Ya no salen los meses antes de ${nombrePeriodo(elegido)}.`);
      }, { class: "boton principal" }),
      ...(persona.activacion
        ? [boton("Quitar mes de activación", () => guardarMes(null, "Listo. Vuelven a salir todos los meses."))]
        : []));
  };

  pintar();
  return caja;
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
  if (android) return android.guardarArchivo(nombre, tipo.split(";")[0], texto);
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
  if (android) {
    seccion.append(
      crear("h3", {}, "Widget"),
      crear("p", { class: "suave" }, "Muestra en tu pantalla de inicio cuántos días faltan."),
      ...datos.personas.map((p) =>
        boton(`Poner widget de ${p.nombre}`, () => android.ponerWidget(p.id))));
  } else if (esAndroid) {
    seccion.append(
      crear("h3", {}, "Widget"),
      crear("p", { class: "suave" }, "Para verlo en tu pantalla de inicio, instala la app para Android. Antes, exporta una copia de tus datos aquí abajo."),
      enlaceExterno("Descargar app para Android", URL_APK, "boton"));
  } else if (esCelular) {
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
  avisar(android ? "Elige dónde guardar la copia." : "Copia creada. Búscala en tus descargas.");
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

// Pantallas donde volver a dibujar borraría lo que la persona está escribiendo.
const esFormulario = () => {
  const { nombre } = rutaActual();
  return ["ajustes", "pague"].includes(nombre) || (nombre === "consultar" && lista.editando);
};

function mostrar() {
  const { nombre, ver, datosRuta } = rutaActual();
  if (["inicio", "faltan", "historial"].includes(nombre)) origen = nombre;
  contenido.replaceChildren(...ver(hoyLima(), ...datosRuta));
  actualizarWidget();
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
  // Versiones anteriores guardaban una clave de IA que ya no se usa.
  localStorage.removeItem("pagos-ruc-clave-ia");
  mostrar();
  window.postMessage({ tipo: "pagos-ruc/lista" }, location.origin);
} catch {
  avisar("Este navegador no permite guardar datos. Prueba fuera del modo privado.");
}

// Instalada en el celular: pide que no se borren los pagos si falta espacio.
if (matchMedia("(display-mode: standalone)").matches) {
  navigator.storage?.persist?.().catch(() => {});
}

// Sin internet e instalable, solo en la versión publicada. En la computadora de desarrollo
// no se usa, porque Live Server comparte la dirección con otros proyectos.
if (location.protocol === "https:" && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
