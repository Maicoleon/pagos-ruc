// Responde preguntas sencillas con lo que está anotado en la app, sin inteligencia artificial.
import { PASOS } from "./config.js";
import { listaMeses } from "./consulta.js";
import {
  MESES, cuantos, estadoPeriodo, fechaCorta, mesesQueFaltan, nombrePeriodo, periodosHistorial
} from "./fechas.js";

export const SUGERENCIAS = [
  "¿Qué meses faltan?", "¿Cuándo vence el próximo?", "¿Cuánto se ha pagado?",
  "¿Qué pasa si pago tarde?", "¿Cómo pago?"
];

const simplificar = (texto) => texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const soles = (monto) => `S/ ${monto.toFixed(2)}`;

// "agosto" o "agosto 2025". Sin año, es el más reciente que ya empezó.
function buscarMes(texto, hoy) {
  const nombres = MESES.map((m) => m.toLowerCase());
  const palabra = texto.match(new RegExp(`\\b(${nombres.join("|")}|septiembre)\\b`))?.[1];
  if (!palabra) return null;
  const mes = String((palabra === "septiembre" ? 8 : nombres.indexOf(palabra)) + 1).padStart(2, "0");
  const anio = texto.match(/\b(20\d{2})\b/)?.[1];
  if (anio) return `${anio}-${mes}`;
  const actual = Number(hoy.slice(0, 4));
  return `${actual}-${mes}` <= hoy.slice(0, 7) ? `${actual}-${mes}` : `${actual - 1}-${mes}`;
}

function sobreMes(periodo, persona, pagos, hoy) {
  const nombre = nombrePeriodo(periodo);
  const pago = pagos.find((p) => p.personaId === persona.id && p.periodo === periodo);
  if (pago) {
    return `Sí, ${nombre} está anotado como pagado` +
      `${pago.fechaPago ? ` el ${fechaCorta(pago.fechaPago)}` : ""}${pago.monto ? `, por ${soles(pago.monto)}` : ""}.`;
  }
  const { vence, dias } = estadoPeriodo(periodo, persona.digitoRuc, false, hoy);
  const revisado = periodosHistorial(persona, pagos, hoy).some((m) => m.periodo === periodo);
  const plazo = !vence ? "No tengo su fecha de vencimiento."
    : dias < 0 ? `Venció el ${fechaCorta(vence)}, hace ${cuantos(-dias, "día", "días")}.`
      : dias === 0 ? "Vence hoy."
        : `Vence el ${fechaCorta(vence)}, en ${cuantos(dias, "día", "días")}.`;
  return revisado || periodo > hoy.slice(0, 7)
    ? `${nombre} no está anotado como pagado. ${plazo}`
    : `No sé si ${nombre} está pagado, porque todavía no se revisó en SUNAT. ${plazo}`;
}

function sobreFaltantes(persona, pagos, hoy) {
  const { vencidos, sinFecha, aTiempo } = mesesQueFaltan(persona, pagos, hoy);
  const partes = [vencidos.length
    ? `A ${persona.nombre} le falta pagar ${cuantos(vencidos.length, "mes vencido", "meses vencidos")}: ${listaMeses(vencidos)}.`
    : `${persona.nombre} no tiene meses vencidos entre los que están anotados.`];
  if (aTiempo.length) partes.push(`Todavía a tiempo: ${listaMeses(aTiempo)}.`);
  if (sinFecha.length) partes.push(`Sin pago y sin fecha conocida: ${listaMeses(sinFecha)}.`);
  partes.push(`Cuento desde ${nombrePeriodo(persona.desde)}.`);
  if (persona.sinRevisar?.length) {
    partes.push(`Faltan revisar en SUNAT: ${listaMeses(persona.sinRevisar.map((periodo) => ({ periodo })))}.`);
  }
  return partes.join(" ");
}

function sobrePagados(persona, pagos) {
  const suyos = pagos.filter((p) => p.personaId === persona.id)
    .sort((a, b) => a.periodo.localeCompare(b.periodo));
  if (!suyos.length) return `No hay pagos anotados de ${persona.nombre}.`;
  const conMonto = suyos.filter((p) => p.monto !== null);
  const total = conMonto.reduce((suma, p) => suma + p.monto, 0);
  const sinMonto = suyos.length - conMonto.length;
  return `${persona.nombre} tiene ${cuantos(suyos.length, "mes pagado", "meses pagados")}: ${listaMeses(suyos)}. ` +
    (conMonto.length ? `En total, ${soles(total)}.` : "No se anotaron los montos.") +
    (conMonto.length && sinMonto ? ` No incluye ${cuantos(sinMonto, "mes", "meses")} sin monto anotado.` : "");
}

function sobreVencimiento(persona, pagos, hoy) {
  const { vencidos, sinFecha, aTiempo } = mesesQueFaltan(persona, pagos, hoy);
  const partes = [];
  if (vencidos.length) partes.push(`Ya vencieron sin pago: ${listaMeses(vencidos)}.`);
  if (aTiempo.length) partes.push(sobreMes(aTiempo[0].periodo, persona, pagos, hoy));
  if (sinFecha.length) partes.push(`No tengo la fecha de ${listaMeses(sinFecha)}. Revísala en SUNAT.`);
  return partes.join(" ") || "No hay pagos pendientes con fecha conocida.";
}

// Devuelve la respuesta, o null si la app no la sabe.
export function responder(pregunta, persona, pagos, hoy) {
  const texto = simplificar(pregunta);
  const dice = (patron) => patron.test(texto);
  const conDigito = (respuesta) => (persona.digitoRuc === null
    ? `Primero elige en Ajustes el último dígito del RUC de ${persona.nombre}. Sin eso no sé las fechas.`
    : respuesta());

  if (dice(/\bcomo (se )?(lo )?(pago|pagar|paga|puedo pagar|declaro|declarar)\b|\bpasos para pagar\b/)) return PASOS.map((p, i) => `${i + 1}. ${p}`).join("\n");
  if (dice(/\bpag\w* tarde\b|\binteres(es)?\b|\bmoratorio\b/)) {
    return "Al pagar fuera de plazo se suma un interés moratorio. SUNAT lo muestra en el formulario 1611, en \"Interés moratorio\". " +
      "Si puede haber además una multa depende del caso: confírmalo con SUNAT.";
  }
  const mes = buscarMes(texto, hoy);
  if (mes) return conDigito(() => sobreMes(mes, persona, pagos, hoy));
  if (dice(/\b(debo|deuda|sin pagar)\b/) ||
      dice(/\b(falta|debe|pendiente|atrasad|vencid).*\b(mes|pag|cuota)|\b(mes|pag|cuota).*\b(falta|debe|pendiente|atrasad|vencid)/) ||
      dice(/^\W*(que|cuanto|cuantos)? ?(me |le )?faltan?\W*$/)) {
    return conDigito(() => sobreFaltantes(persona, pagos, hoy) +
      (dice(/\bcuanto|\bmonto/) ? " El monto exacto lo muestra SUNAT al llenar el formulario." : ""));
  }
  if (dice(/\b(vence|vencimiento)|\bcuando\b.*\bpag|\bproxim\w* pago/)) {
    return conDigito(() => sobreVencimiento(persona, pagos, hoy));
  }
  if (dice(/\b(cuanto|cuales|que meses|ultimo|total)\b.*\bpag/)) return sobrePagados(persona, pagos);
  return null;
}

// Una línea por mes, sin nombre ni RUC, para darle contexto a la IA.
export function analizarMeses(persona, pagos, hoy) {
  const lineas = periodosHistorial(persona, pagos, hoy).slice(0, 36).reverse().map((mes) => {
    const pago = pagos.find((p) => p.personaId === persona.id && p.periodo === mes.periodo);
    const vence = mes.vence ? `vencimiento ${fechaCorta(mes.vence)}` : "vencimiento desconocido";
    const situacion = pago
      ? `pagado${pago.fechaPago ? ` el ${fechaCorta(pago.fechaPago)}` : ""}${pago.monto ? `, ${soles(pago.monto)}` : ""}`
      : mes.estado === "vencido" ? "sin pago, vencido" : "sin pago";
    return `- ${nombrePeriodo(mes.periodo)}: ${situacion}; ${vence}.`;
  });
  return [...lineas, "De cualquier otro mes no se sabe si está pagado."];
}
