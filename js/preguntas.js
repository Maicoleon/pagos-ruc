// Preguntas frecuentes. Se responden solo con lo que está anotado en la app.
import { PASOS } from "./config.js";
import { listaMeses } from "./consulta.js";
import { cuantos, estaActivo, fechaCorta, inicioDe, mesesQueFaltan, nombrePeriodo } from "./fechas.js";

const soles = (monto) => `S/ ${monto.toFixed(2)}`;

const pagosDe = (persona, pagos) => pagos
  .filter((p) => p.personaId === persona.id && estaActivo(persona, p.periodo))
  .sort((a, b) => a.periodo.localeCompare(b.periodo));

function sobreFaltantes(persona, pagos, hoy) {
  const { vencidos, sinFecha, aTiempo } = mesesQueFaltan(persona, pagos, hoy);
  const partes = [vencidos.length
    ? `A ${persona.nombre} le falta pagar ${cuantos(vencidos.length, "mes vencido", "meses vencidos")}: ${listaMeses(vencidos)}.`
    : `${persona.nombre} no tiene meses vencidos entre los que están anotados.`];
  if (aTiempo.length) partes.push(`Todavía a tiempo: ${listaMeses(aTiempo)}.`);
  if (sinFecha.length) partes.push(`Sin pago y sin fecha conocida: ${listaMeses(sinFecha)}.`);
  partes.push(`Cuento desde ${nombrePeriodo(inicioDe(persona))}.`);
  const sinRevisar = (persona.sinRevisar ?? []).filter((periodo) => estaActivo(persona, periodo));
  if (sinRevisar.length) {
    partes.push(`Faltan revisar en SUNAT: ${listaMeses(sinRevisar.map((periodo) => ({ periodo })))}.`);
  }
  return partes.join(" ");
}

function sobreVencimiento(persona, pagos, hoy) {
  const { sinFecha, aTiempo: [mes] } = mesesQueFaltan(persona, pagos, hoy);
  if (mes) {
    const plazo = mes.dias === 0 ? "vence hoy"
      : `vence el ${fechaCorta(mes.vence)}, en ${cuantos(mes.dias, "día", "días")}`;
    return `${nombrePeriodo(mes.periodo)} ${plazo}.`;
  }
  return sinFecha.length
    ? `No tengo la fecha de ${listaMeses(sinFecha)}. Revísala en SUNAT.`
    : "No hay un próximo pago pendiente con fecha conocida.";
}

function sobrePagados(persona, pagos) {
  const suyos = pagosDe(persona, pagos);
  if (!suyos.length) return `No hay pagos anotados de ${persona.nombre}.`;
  return `${persona.nombre} tiene ${cuantos(suyos.length, "mes pagado", "meses pagados")}: ${listaMeses(suyos)}.`;
}

function sobreMontos(persona, pagos) {
  const suyos = pagosDe(persona, pagos);
  if (!suyos.length) return `No hay pagos anotados de ${persona.nombre}.`;
  const conMonto = suyos.filter((p) => p.monto !== null);
  if (!conMonto.length) return "No se anotaron los montos.";
  const total = conMonto.reduce((suma, p) => suma + p.monto, 0);
  const sinMonto = suyos.length - conMonto.length;
  return `En total, ${soles(total)}.` +
    (sinMonto ? ` No incluye ${cuantos(sinMonto, "mes", "meses")} sin monto anotado.` : "");
}

function sobreUltimo(persona, pagos) {
  const ultimo = pagosDe(persona, pagos).at(-1);
  if (!ultimo) return `No hay pagos anotados de ${persona.nombre}.`;
  return `El mes más reciente pagado es ${nombrePeriodo(ultimo.periodo)}` +
    (ultimo.fechaPago ? `. Se pagó el ${fechaCorta(ultimo.fechaPago)}` : "") +
    (ultimo.monto ? `, por ${soles(ultimo.monto)}.` : ".");
}

// Lista de [pregunta, respuesta] para una persona.
export function preguntasFrecuentes(persona, pagos, hoy) {
  const conDigito = (responder) => (persona.digitoRuc === null
    ? `Primero elige en Ajustes el último dígito del RUC de ${persona.nombre}. Sin eso no sé las fechas.`
    : responder(persona, pagos, hoy));
  return [
    ["¿Qué meses faltan pagar?", conDigito(sobreFaltantes)],
    ["¿Cuándo vence el próximo pago?", conDigito(sobreVencimiento)],
    ["¿Qué meses ya se pagaron?", sobrePagados(persona, pagos)],
    ["¿Cuál fue el último mes pagado?", sobreUltimo(persona, pagos)],
    ["¿Cuánto se ha pagado en total?", sobreMontos(persona, pagos)],
    ["¿Cuánto debo pagar?", "El monto exacto lo muestra SUNAT al llenar el formulario 1611."],
    ["¿Cómo pago?", PASOS.map((p, i) => `${i + 1}. ${p}`).join("\n")],
    ["¿Qué pasa si pago tarde?", "Se suma un interés moratorio. SUNAT lo muestra en el formulario 1611, en \"Interés moratorio\". " +
      "Si puede haber además una multa depende del caso: confírmalo con SUNAT."],
    ["¿Qué significa \"Sin revisar\"?", "Que la app no sabe si ese mes está pagado. Toca \"Ver meses\" en Inicio y consúltalo en SUNAT."]
  ];
}
