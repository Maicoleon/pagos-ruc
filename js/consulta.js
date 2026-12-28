// Lee y explica el resultado de la "Consulta general" de SUNAT que la persona copia y pega.
// Todo ocurre en el navegador. El texto y el RUC completo no se guardan ni se envían.
import { cuantos, estadoPeriodo, fechaCorta, nombrePeriodo, siguientePeriodo } from "./fechas.js";

const FORMULARIO = "1611";

const aPeriodo = (texto) => texto && `${texto.slice(0, 4)}-${texto.slice(4)}`;

const PERIODO = "20\\d{2}(?:0[1-9]|1[0-2])";
// Al copiar en un celular, un periodo puede quedar pegado al texto o al monto anterior.
const ANTES = "(^|\\D|\\.\\d{2})";

// Devuelve null si el texto no parece un resultado de esa consulta.
export function leerResultado(copiado) {
  const texto = copiado.replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, "");   // caracteres invisibles
  const dato = (patron) => texto.match(patron)?.[1] ?? null;
  const desde = aPeriodo(dato(new RegExp(`DESDE\\s*:?\\s*(${PERIODO})(?!\\d)`, "i")));
  const hasta = aPeriodo(dato(new RegExp(`HASTA\\s*:?\\s*(${PERIODO})(?!\\d)`, "i")));
  const formulario = dato(/FORMULARIO\s*:?\s*(\d{3,4}|-*\s*TODOS)/i);

  // Cada fila empieza con periodo, formulario y número de orden.
  const tabla = texto.split(/OBSERVACIONES/i)[0];
  const cuerpo = tabla.split(/<?\s*Anterior/i)[0];
  const inicios = [...cuerpo.matchAll(new RegExp(
    `${ANTES}(${PERIODO})(?:[\\s*]+(\\d{3,4})[\\s*]+|[\\s*]*(${FORMULARIO})[\\s*]*)(\\d{6,})`, "g"))]
    .map((m) => ({ lugar: m.index + m[1].length, periodo: m[2], formulario: m[3] ?? m[4], orden: m[5] }));
  const filas = inicios.map((inicio, i) => {
    const fila = cuerpo.slice(inicio.lugar, inicios[i + 1]?.lugar).trim();
    const fecha = fila.match(/(\d{2})[/-](\d{2})[/-](20\d{2})/);
    const resto = fecha ? fila.slice(fecha.index + fecha[0].length) : "";
    const monto = resto.match(/\d[\d,]*\.\d{2}(?!\d)/) ?? resto.match(/\d[\d,]*(?:\.\d)?$/);
    const completa = fecha && monto;
    return {
      periodo: aPeriodo(inicio.periodo),
      formulario: inicio.formulario,
      orden: inicio.orden,
      fecha: completa && `${fecha[3]}-${fecha[2]}-${fecha[1]}`,
      monto: completa && Number(monto[0].replaceAll(",", "")),
      rechazado: fila.includes("*")   // SUNAT marca así los cheques rechazados
    };
  });

  // Meses que se ven en la tabla, aunque su fila no se haya podido leer o sea de otro formulario.
  const sinCabecera = cuerpo.replace(new RegExp(`(?:DESDE|HASTA)\\s*:?\\s*${PERIODO}`, "gi"), " ");
  const mencionados = [...sinCabecera.matchAll(new RegExp(`${ANTES}(${PERIODO})(?!\\d)`, "g"))]
    .map((m) => aPeriodo(m[2])).concat(filas.map((f) => f.periodo));

  const hayRango = Boolean(desde && hasta && desde <= hasta);
  if (!filas.length && !hayRango) return null;
  return {
    desde: hayRango ? desde : null,
    hasta: hayRango ? hasta : null,
    ultimoDigito: dato(/RUC\s*:?\s*\d{10}(\d)(?!\d)/i),
    // Solo se puede decir que falta un mes si la consulta incluía el formulario del Nuevo RUS.
    incluyeFormulario: !formulario || formulario === FORMULARIO || /TODOS/i.test(formulario),
    mencionados: [...new Set(mencionados)],
    // La tabla termina con los botones de página y las observaciones. Sin eso, la copia está cortada.
    cortado: !/OBSERVACIONES|Siguiente/i.test(texto),
    filas: filas.filter((f) => f.formulario === FORMULARIO),
    // Con varias páginas solo se ve una parte: no se puede saber qué falta.
    variasPaginas: (tabla.match(/Anterior([\s\d.…]*)Siguiente/i)?.[1].match(/\d+/g) ?? []).length > 1,
    otras: filas.filter((f) => f.formulario !== FORMULARIO).length,
    incompletas: filas.some((f) => f.monto === null)
  };
}

// ¿Se puede afirmar que un mes que no aparece está sin pagar?
export function esCompleto(resultado) {
  return Boolean(resultado.desde && resultado.incluyeFormulario && !resultado.variasPaginas && !resultado.cortado);
}

// Un elemento por mes, del más antiguo al más reciente.
export function analizar(resultado, persona, pagos, hoy) {
  const { desde, hasta, filas, mencionados } = resultado;
  const periodos = new Set(filas.map((f) => f.periodo));
  if (esCompleto(resultado)) {
    const actual = hoy.slice(0, 7);
    const fin = hasta < actual ? hasta : actual;
    for (let p = desde; p <= fin; p = siguientePeriodo(p)) periodos.add(p);
  }
  return [...periodos].sort().map((periodo) => {
    const suyas = filas.filter((f) => f.periodo === periodo);
    const validas = suyas.filter((f) => !f.rechazado && f.monto > 0)
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
    const mes = {
      ...estadoPeriodo(periodo, persona.digitoRuc, validas.length > 0, hoy),
      anotado: pagos.some((p) => p.personaId === persona.id && p.periodo === periodo)
    };
    if (validas.length) {
      const ultima = validas.at(-1);
      return {
        ...mes, tipo: "pagado", fecha: ultima.fecha, orden: ultima.orden,
        monto: Math.round(validas.reduce((suma, f) => suma + f.monto, 0) * 100) / 100
      };
    }
    if (suyas.some((f) => f.rechazado)) return { ...mes, tipo: "rechazado" };
    if (suyas.some((f) => f.monto === null)) return { ...mes, tipo: "incompleto" };
    // SUNAT muestra algo de ese mes que no se entendió: no se puede decir que falta.
    if (!suyas.length && mencionados.includes(periodo)) return { ...mes, tipo: "incompleto" };
    return { ...mes, tipo: suyas.length ? "declarado-sin-pago" : "no-aparece" };
  });
}

export const listaMeses = (meses) =>
  new Intl.ListFormat("es").format(meses.map((m) => nombrePeriodo(m.periodo)));
const soles = (monto) => `S/ ${monto.toFixed(2)}`;

export function detalleMes(mes) {
  if (mes.tipo === "pagado") {
    const plazo = !mes.vence ? "" : mes.fecha <= mes.vence ? ", a tiempo" : ", fuera de plazo";
    return `Pagó ${soles(mes.monto)} el ${fechaCorta(mes.fecha)}${plazo}.`;
  }
  if (mes.tipo === "rechazado") return "Se pagó con un cheque rechazado. Revísalo en SUNAT.";
  if (mes.tipo === "incompleto") return "Aparece en SUNAT, pero no se pudo leer bien. Revísalo en la tabla.";
  const inicio = mes.tipo === "declarado-sin-pago" ? "Se declaró, pero sin pago." : "No hay pago.";
  if (!mes.vence) return `${inicio} No tenemos su fecha de vencimiento.`;
  return mes.estado === "vencido"
    ? `${inicio} Venció el ${fechaCorta(mes.vence)}, hace ${cuantos(-mes.dias, "día", "días")}.`
    : `${inicio} Hay plazo hasta el ${fechaCorta(mes.vence)}.`;
}

// Explicación en palabras sencillas. "aQuien" es, por ejemplo, "A Papá".
export function describir(resultado, meses, aQuien) {
  const pagados = meses.filter((m) => m.tipo === "pagado");
  const revisar = meses.filter((m) => ["rechazado", "incompleto"].includes(m.tipo));
  const pendientes = meses.filter((m) => ["no-aparece", "declarado-sin-pago"].includes(m.tipo));
  const vencidos = pendientes.filter((m) => m.estado === "vencido");
  const sinFecha = pendientes.filter((m) => m.estado === "sin-fecha");
  const aTiempo = pendientes.filter((m) => ["al-dia", "por-vencer"].includes(m.estado));

  const lineas = [];
  const decir = (texto, clase = "") => lineas.push({ texto, clase });

  // Lo más importante primero.
  let titulo = { texto: "Esto es lo que encontramos", clase: "" };
  if (vencidos.length) {
    titulo = { texto: `${aQuien} le falta pagar ${cuantos(vencidos.length, "mes", "meses")}`, clase: "deuda" };
    decir(`${listaMeses(vencidos)}.`, "periodo");
  } else if (esCompleto(resultado) && !revisar.length && !sinFecha.length) {
    titulo = { texto: `${aQuien} no le falta ningún mes vencido`, clase: "bien" };
    decir("En los meses que consultaste.", "periodo");
  }

  if (pagados.length) {
    const total = pagados.reduce((suma, m) => suma + m.monto, 0);
    decir(`✅ Ya pagó ${cuantos(pagados.length, "mes", "meses")}: ${listaMeses(pagados)}. En total, ${soles(total)}.`);
  } else {
    decir("No aparece ningún pago del Nuevo RUS.");
  }
  for (const mes of aTiempo) {
    decir(`⏳ ${nombrePeriodo(mes.periodo)} todavía está a tiempo: vence el ${fechaCorta(mes.vence)}.`);
  }
  if (sinFecha.length) decir(`❔ Sin pago y sin fecha conocida: ${listaMeses(sinFecha)}.`);
  if (revisar.length) decir(`⚠️ Revisa en SUNAT: ${listaMeses(revisar)}.`);
  if (!resultado.incluyeFormulario) {
    decir("⚠️ Buscaste otro formulario. Para saber qué meses faltan, elige el 1611.");
  } else if (!resultado.desde) {
    decir("⚠️ No se copió la parte de arriba de la página, así que no sabemos qué meses faltan. Copia toda la página.");
  } else if (resultado.cortado) {
    decir("⚠️ La copia está cortada, así que no sabemos qué meses faltan. Copia toda la página.");
  } else if (resultado.variasPaginas) {
    decir("⚠️ El resultado tiene varias páginas y solo se ve una, así que no sabemos qué meses faltan. Busca menos meses por vez.");
  } else {
    decir(`Revisaste de ${nombrePeriodo(resultado.desde)} a ${nombrePeriodo(resultado.hasta)}. De otros meses no sabemos.`, "suave");
  }
  if (resultado.otras) {
    decir(`Hay ${cuantos(resultado.otras, "fila", "filas")} de otros formularios que no se explican aquí.`, "suave");
  }
  return { titulo, lineas, pagados, revisar, vencidos };
}
