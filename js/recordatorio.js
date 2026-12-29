// Crea el archivo .ics con avisos para el calendario del celular.
import { CRONOGRAMA } from "./cronograma.js";
import { estadoPeriodo, fechaCorta, inicioDe, mesesQueFaltan, nombrePeriodo, sumarDias } from "./fechas.js";

const DIAS_ANTES = [7, 1];
// 9:00 de la mañana en Lima, que está siempre 5 horas detrás de UTC.
const HORA_INICIO = "T140000Z";
const HORA_FIN = "T141500Z";

const sinGuiones = (fecha) => fecha.replaceAll("-", "");

const escapar = (texto) => texto
  .replace(/[\\;,]/g, "\\$&")
  .replace(/\r\n|\r|\n/g, "\\n");

// El formato permite 75 bytes por línea. Lo que sobra sigue en otra que empieza con un espacio.
function doblar(linea) {
  const bytes = (texto) => new TextEncoder().encode(texto).length;
  const partes = [];
  let actual = "";
  for (const letra of linea) {
    if (bytes(actual + letra) > 75) {
      partes.push(actual);
      actual = " ";
    }
    actual += letra;
  }
  return [...partes, actual].join("\r\n");
}

// Avisos de hoy en adelante, solo de meses sin pagar y con fecha oficial.
export function avisosPendientes(personas, pagos, hoy) {
  const avisos = [];
  for (const persona of personas) {
    if (persona.digitoRuc === null) continue;
    const pagados = new Set(
      pagos.filter((p) => p.personaId === persona.id).map((p) => p.periodo)
    );
    for (const periodo of Object.keys(CRONOGRAMA)) {
      if (periodo < inicioDe(persona) || pagados.has(periodo)) continue;
      const { vence } = estadoPeriodo(periodo, persona.digitoRuc, false, hoy);
      for (const dias of DIAS_ANTES) {
        const fecha = sumarDias(vence, -dias);
        if (fecha >= hoy) avisos.push({ persona, periodo, vence, dias, fecha });
      }
    }
  }
  return avisos;
}

// El siguiente mes sin pagar que todavía no vence. Los vencidos no se incluyen.
export function proximoPago(persona, pagos, hoy) {
  const pagados = new Set(
    pagos.filter((p) => p.personaId === persona.id).map((p) => p.periodo)
  );
  return Object.keys(CRONOGRAMA).sort()
    .filter((periodo) => periodo >= inicioDe(persona) && !pagados.has(periodo))
    .map((periodo) => estadoPeriodo(periodo, persona.digitoRuc, false, hoy))
    .find((mes) => mes.vence && mes.dias >= 0) ?? null;
}

// Lo que necesita el widget de Android: por persona, los meses sin pagar que aún no vencen.
// Lleva todos los que ya tienen fecha, para que la cuenta siga sola aunque no se abra la app.
export function resumenWidget(personas, pagos, hoy) {
  return personas.map((persona) => {
    const pagados = new Set(pagos.filter((p) => p.personaId === persona.id).map((p) => p.periodo));
    const meses = persona.digitoRuc === null ? [] : Object.keys(CRONOGRAMA).sort()
      .filter((periodo) => periodo >= inicioDe(persona) && !pagados.has(periodo))
      .map((periodo) => ({ periodo, nombre: nombrePeriodo(periodo), vence: CRONOGRAMA[periodo][persona.digitoRuc] }))
      .filter((mes) => mes.vence >= hoy);
    const vencidos = persona.digitoRuc === null ? 0 : mesesQueFaltan(persona, pagos, hoy).vencidos.length;
    return { id: persona.id, nombre: persona.nombre, digito: persona.digitoRuc !== null, meses, vencidos };
  });
}

// Abre Google Calendar con el recordatorio ya escrito. La persona solo toca Guardar.
export function enlaceCalendario(persona, { periodo, vence, dias }) {
  const antes = DIAS_ANTES.filter((n) => n <= dias);
  if (!antes.length) return null;
  const fecha = sinGuiones(sumarDias(vence, -antes[0]));
  const datos = new URLSearchParams({
    action: "TEMPLATE",
    text: `Pagar RUC de ${persona.nombre} (vence el ${fechaCorta(vence)})`,
    dates: `${fecha}${HORA_INICIO}/${fecha}${HORA_FIN}`,
    details: `Periodo ${nombrePeriodo(periodo)}. Si ya pagaste, ignora este aviso.`
  });
  // Se repite una vez: 7 días antes y 1 día antes.
  if (antes.length > 1) datos.set("recur", `RRULE:FREQ=DAILY;INTERVAL=${antes[0] - antes[1]};COUNT=2`);
  return `https://calendar.google.com/calendar/render?${datos}`;
}

export function crearICS(avisos) {
  const creado = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const lineas = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Pagos RUC Familia//ES", "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH"
  ];
  for (const { persona, periodo, vence, dias, fecha } of avisos) {
    const cuando = dias === 1 ? "vence mañana" : `vence en ${dias} días`;
    const titulo = escapar(`Pago RUC de ${persona.nombre}: ${cuando}`);
    lineas.push(
      "BEGIN:VEVENT",
      // El mismo aviso conserva su UID, para que el calendario pueda reconocerlo si se repite.
      `UID:${persona.id}-${periodo}-${dias}d@pagos-ruc`,
      `DTSTAMP:${creado}`,
      `DTSTART:${sinGuiones(fecha)}${HORA_INICIO}`,
      `DTEND:${sinGuiones(fecha)}${HORA_FIN}`,
      `SUMMARY:${titulo}`,
      `DESCRIPTION:${escapar(`Periodo ${nombrePeriodo(periodo)}. Vence el ${fechaCorta(vence)}. Si ya pagaste, ignora este aviso.`)}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${titulo}`, "TRIGGER:PT0S", "END:VALARM",
      "END:VEVENT"
    );
  }
  lineas.push("END:VCALENDAR");
  return lineas.map(doblar).join("\r\n") + "\r\n";
}
