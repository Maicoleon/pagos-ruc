// Fechas, estados y cálculo de los meses que faltan.
// Las fechas son textos "AAAA-MM-DD" y los periodos "AAAA-MM": así no hay errores de zona horaria.
import { CRONOGRAMA } from "./cronograma.js";

export const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Setiembre", "Octubre", "Noviembre", "Diciembre"
];

export const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

export function hoyLima() {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const valor = (tipo) => partes.find((p) => p.type === tipo).value;
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

function aUTC(fecha) {
  const [a, m, d] = fecha.split("-").map(Number);
  return Date.UTC(a, m - 1, d);
}

export function diasEntre(desde, hasta) {
  return Math.round((aUTC(hasta) - aUTC(desde)) / 86400000);
}

export function sumarDias(fecha, dias) {
  return new Date(aUTC(fecha) + dias * 86400000).toISOString().slice(0, 10);
}

export function nombrePeriodo(periodo) {
  const [a, m] = periodo.split("-");
  return `${MESES[Number(m) - 1]} ${a}`;
}

export function fechaCorta(fecha) {
  return fecha.split("-").reverse().join("/");
}

// "28 de diciembre de 2026"
export function fechaLarga(fecha) {
  const [a, m, d] = fecha.split("-").map(Number);
  return `${d} de ${MESES[m - 1].toLowerCase()} de ${a}`;
}

export function siguientePeriodo(periodo) {
  const [a, m] = periodo.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

// Estado de un periodo. "vence" y "dias" son null si no hay fecha oficial.
export function estadoPeriodo(periodo, digitoRuc, pagado, hoy) {
  const vence = CRONOGRAMA[periodo]?.[digitoRuc] ?? null;
  const dias = vence ? diasEntre(hoy, vence) : null;
  let estado;
  if (pagado) estado = "pagado";
  else if (dias === null) estado = "sin-fecha";
  else if (dias < 0) estado = "vencido";
  else if (dias <= 7) estado = "por-vencer";
  else estado = "al-dia";
  return { periodo, vence, dias, estado };
}

// Anota que ya se sabe qué pasó entre dos meses. Si quedan meses en medio sin revisar,
// los guarda aparte para no contarlos como faltantes.
export function marcarRevisados(persona, desde, hasta) {
  const { sinRevisar = [], ...resto } = persona;
  const pendientes = new Set(sinRevisar);
  for (let p = desde; p < persona.desde; p = siguientePeriodo(p)) pendientes.add(p);
  for (let p = desde; p <= hasta; p = siguientePeriodo(p)) pendientes.delete(p);
  const nueva = { ...resto, desde: desde < persona.desde ? desde : persona.desde };
  return pendientes.size ? { ...nueva, sinRevisar: [...pendientes].sort() } : nueva;
}

// Antes de su mes de activación, el RUC no existía: esos meses no se muestran ni se cuentan.
export const estaActivo = (persona, periodo) => !persona.activacion || periodo >= persona.activacion;

// Primer mes que se cuenta.
export const inicioDe = (persona) =>
  (estaActivo(persona, persona.desde) ? persona.desde : persona.activacion);

// Todos los periodos de una persona, desde su primer mes hasta el mes actual.
export function periodosDe(persona, pagos, hoy) {
  const actual = hoy.slice(0, 7);
  const inicio = inicioDe(persona);
  const ultimo = inicio > actual ? inicio : actual;
  const pagados = new Set(
    pagos.filter((p) => p.personaId === persona.id).map((p) => p.periodo)
  );
  const sinRevisar = new Set(persona.sinRevisar);
  const lista = [];
  for (let p = inicio; p <= ultimo; p = siguientePeriodo(p)) {
    // De un mes que nadie revisó no se sabe si falta.
    if (pagados.has(p) || !sinRevisar.has(p)) lista.push(estadoPeriodo(p, persona.digitoRuc, pagados.has(p), hoy));
  }
  return lista;
}

// Meses para el historial: los controlados más cualquier otro que tenga un pago anotado.
export function periodosHistorial(persona, pagos, hoy) {
  const lista = periodosDe(persona, pagos, hoy);
  const vistos = new Set(lista.map((p) => p.periodo));
  for (const { personaId, periodo } of pagos) {
    if (personaId === persona.id && !vistos.has(periodo) && estaActivo(persona, periodo)) {
      lista.push(estadoPeriodo(periodo, persona.digitoRuc, true, hoy));
    }
  }
  return lista.sort((a, b) => b.periodo.localeCompare(a.periodo));
}

// Meses sin pagar, del más antiguo al más reciente y separados por situación.
export function mesesQueFaltan(persona, pagos, hoy) {
  const sinPagar = periodosDe(persona, pagos, hoy).filter((p) => p.estado !== "pagado");
  return {
    vencidos: sinPagar.filter((p) => p.estado === "vencido"),
    sinFecha: sinPagar.filter((p) => p.estado === "sin-fecha"),
    aTiempo: sinPagar.filter((p) => p.estado === "por-vencer" || p.estado === "al-dia")
  };
}
