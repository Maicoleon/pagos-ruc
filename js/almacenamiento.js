// Leer y guardar los datos en este celular.
const CLAVE = "pagos-ruc";
const PERIODO = /^20\d{2}-(0[1-9]|1[0-2])$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9-]+$/i;

// Descarta fechas que no existen, como 2026-02-31.
function esFecha(texto) {
  if (!FECHA.test(texto)) return false;
  const fecha = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(texto);
}

export const esPeriodo = (texto) => PERIODO.test(texto);

function esPago(p) {
  return p && typeof p.personaId === "string" && PERIODO.test(p.periodo) &&
    (p.fechaPago === null || esFecha(p.fechaPago)) &&
    (p.monto === null || (Number.isFinite(p.monto) && p.monto >= 0)) &&
    typeof p.operacion === "string";
}

function datosIniciales() {
  return {
    version: 1,
    personas: [
      { id: "papa", nombre: "Papá", digitoRuc: null, desde: "2026-12" },
      { id: "mama", nombre: "Mamá", digitoRuc: null, desde: "2026-12" }
    ],
    pagos: []
  };
}

function esPersona(p) {
  return p && ID.test(p.id) && typeof p.nombre === "string" && p.nombre.trim() !== "" &&
    PERIODO.test(p.desde) &&
    (p.sinRevisar === undefined ||
      (Array.isArray(p.sinRevisar) && p.sinRevisar.every((m) => PERIODO.test(m)))) &&
    (p.activacion === undefined || PERIODO.test(p.activacion)) &&
    (p.desdeConsulta === undefined || typeof p.desdeConsulta === "boolean") &&
    (p.digitoRuc === null ||
      (Number.isInteger(p.digitoRuc) && p.digitoRuc >= 0 && p.digitoRuc <= 9));
}

const sinRepetidos = (lista) => new Set(lista).size === lista.length;

function sonValidos(datos) {
  return datos?.version === 1 &&
    Array.isArray(datos.personas) && datos.personas.length > 0 &&
    datos.personas.every(esPersona) &&
    sinRepetidos(datos.personas.map((p) => p.id)) &&
    Array.isArray(datos.pagos) && datos.pagos.every(esPago) &&
    sinRepetidos(datos.pagos.map((p) => `${p.personaId}/${p.periodo}`)) &&
    (datos.corregidos === undefined || (Array.isArray(datos.corregidos) &&
      datos.corregidos.every((c) => c && typeof c.personaId === "string" && PERIODO.test(c.periodo))));
}

// Lee el texto de una copia. Devuelve null si no es una copia válida de esta app.
// Solo pasan los campos conocidos: cualquier otro dato del archivo se descarta.
export function leerCopia(texto) {
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!sonValidos(datos)) return null;
  const ids = new Set(datos.personas.map((p) => p.id));
  if (!datos.pagos.every((p) => ids.has(p.personaId))) return null;
  const copia = {
    version: 1,
    personas: datos.personas.map(({ id, nombre, digitoRuc, desde, sinRevisar, desdeConsulta, activacion }) => ({
      id, nombre: nombre.trim().slice(0, 30), digitoRuc, desde,
      ...(sinRevisar?.length ? { sinRevisar } : {}),
      ...(desdeConsulta === undefined ? {} : { desdeConsulta }),
      ...(activacion === undefined ? {} : { activacion })
    })),
    pagos: datos.pagos.map(({ personaId, periodo, fechaPago, monto, operacion }) =>
      ({ personaId, periodo, fechaPago, monto, operacion: operacion.slice(0, 30) }))
  };
  const corregidos = (datos.corregidos ?? []).map(({ personaId, periodo }) => ({ personaId, periodo }));
  return corregidos.length ? { ...copia, corregidos } : copia;
}

export function leer() {
  const texto = localStorage.getItem(CLAVE);
  if (texto === null) return { datos: datosIniciales(), danados: false };
  try {
    const datos = JSON.parse(texto);
    if (sonValidos(datos)) return { datos, danados: false };
  } catch { /* se trata igual que un dato no válido */ }
  // No se pierde lo que había: queda una copia aparte.
  localStorage.setItem(`${CLAVE}-danado`, texto);
  return { datos: datosIniciales(), danados: true };
}

export function guardar(datos) {
  localStorage.setItem(CLAVE, JSON.stringify(datos));
}

const esElPago = (personaId, periodo) => (p) =>
  p.personaId === personaId && p.periodo === periodo;

export function buscarPago(datos, personaId, periodo) {
  return datos.pagos.find(esElPago(personaId, periodo));
}

export function sinPago(datos, personaId, periodo) {
  const es = esElPago(personaId, periodo);
  return { ...datos, pagos: datos.pagos.filter((p) => !es(p)) };
}

// Solo queda un pago por persona y periodo: el nuevo reemplaza al anterior.
export function conPago(datos, pago) {
  const { corregidos = [], ...resto } = sinPago(datos, pago.personaId, pago.periodo);
  const otros = corregidos.filter((c) => !esElPago(pago.personaId, pago.periodo)(c));
  const nuevos = { ...resto, pagos: [...resto.pagos, pago] };
  return otros.length ? { ...nuevos, corregidos: otros } : nuevos;
}

// La persona dice que este mes no está pagado. Se recuerda para que
// la actualización automática no lo vuelva a marcar.
export function corregirNoPagado(datos, personaId, periodo) {
  const resto = sinPago(datos, personaId, periodo);
  if (fueCorregido(datos, personaId, periodo)) return resto;
  return { ...resto, corregidos: [...(datos.corregidos ?? []), { personaId, periodo }] };
}

export function fueCorregido(datos, personaId, periodo) {
  return (datos.corregidos ?? []).some(esElPago(personaId, periodo));
}
