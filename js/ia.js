// Preguntas a Gemini, la IA de Google, con la clave gratuita de cada persona.
// La clave se guarda solo en este navegador y no va en la copia de los datos.
import { analizarMeses } from "./preguntas.js";
import { fechaCorta } from "./fechas.js";

const URL_IA = "https://generativelanguage.googleapis.com/v1beta/models";
// Todos tienen nivel gratuito (ai.google.dev/gemini-api/docs/pricing).
// Se empieza por el más rápido. Si uno no responde o llegó a su límite, se prueba el siguiente.
const MODELOS = [
  { nombre: "gemini-3.5-flash-lite", pensar: "minimal", segundos: 15 },
  { nombre: "gemini-3.1-flash-lite", pensar: "minimal", segundos: 15 },
  { nombre: "gemini-helium", pensar: "low", segundos: 30 }
];
const LUGAR = "pagos-ruc-clave-ia";

export const URL_CLAVE = "https://aistudio.google.com/apikey";
export const leerClave = () => localStorage.getItem(LUGAR) ?? "";
export const guardarClave = (clave) => localStorage.setItem(LUGAR, clave);
export const borrarClave = () => localStorage.removeItem(LUGAR);
// Las claves de Gemini son largas: así no se guarda por error una Clave SOL.
export const pareceClave = (texto) => /^[\w.-]{30,200}$/.test(texto);

// Enlace para activar la IA en otro navegador. Va después de "#", así que no se envía al servidor.
export const enlaceActivar = () => `${location.origin}${location.pathname}#activar-ia=${leerClave()}`;

// Oculta números largos, como un RUC, DNI, celular o tarjeta.
const ocultarNumeros = (texto) => texto.replace(/\d(?:[ .-]?\d){7,}/g, "[número oculto]");

function instrucciones(persona, pagos, hoy) {
  return [
    "Ayudas a una familia de Perú con el pago mensual de un RUC del Nuevo RUS (formulario virtual 1611 de SUNAT).",
    "Responde en español sencillo y breve, sin tecnicismos y sin formato Markdown.",
    "Para los pagos y vencimientos usa solo los datos de abajo. No calcules ni inventes fechas, montos, multas ni normas.",
    "No puedes ver SUNAT ni buscar en internet. Si no estás seguro o algo pudo cambiar, dilo y recomienda confirmarlo en sunat.gob.pe.",
    "Nunca pidas el RUC, el DNI, la Clave SOL ni datos de pago.",
    `Hoy es ${fechaCorta(hoy)}.`,
    "Meses anotados en la app (los marcó la persona o se leyeron de una consulta en SUNAT):",
    ...analizarMeses(persona, pagos, hoy)
  ].join("\n");
}

function explicarError(estado, cuerpo) {
  const error = (Array.isArray(cuerpo) ? cuerpo[0] : cuerpo)?.error;
  const claveMala = error?.details?.some((d) => d.reason === "API_KEY_INVALID");
  if (claveMala || estado === 401 || estado === 403) {
    return "Gemini no aceptó la clave. Revisa que esté completa o crea otra.";
  }
  if (estado === 429) return "Se acabó el límite gratis por ahora. Prueba en unos minutos o mañana.";
  if (estado >= 500) return "Gemini no está disponible en este momento. Prueba en unos minutos.";
  return "Gemini no pudo responder esta pregunta.";
}

// Hace la pregunta a un modelo. Si conviene probar con otro, el error lleva "otro: true".
async function pedir(modelo, contenido) {
  const fallo = (mensaje, otro) => Object.assign(new Error(mensaje), { otro });
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), modelo.segundos * 1000);
  let respuesta;
  let cuerpo;
  try {
    respuesta = await fetch(`${URL_IA}/${modelo.nombre}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": leerClave() },
      body: JSON.stringify({
        ...contenido,
        generationConfig: { maxOutputTokens: 3000, thinkingConfig: { thinkingLevel: modelo.pensar } }
      }),
      signal: corte.signal
    });
    cuerpo = await respuesta.json();
  } catch {
    if (corte.signal.aborted) throw fallo("Gemini tardó demasiado.", true);
    if (!respuesta) throw fallo("No se pudo conectar con Gemini. Revisa tu internet.", false);
  } finally {
    clearTimeout(reloj);
  }
  if (!respuesta.ok) {
    throw fallo(explicarError(respuesta.status, cuerpo),
      respuesta.status === 404 || respuesta.status === 429 || respuesta.status >= 500);
  }
  const texto = (cuerpo?.candidates?.[0]?.content?.parts ?? [])
    .filter((parte) => parte.text && !parte.thought)
    .map((parte) => parte.text)
    .join("").replaceAll("**", "").trim();
  if (!texto) throw fallo("Gemini no devolvió una respuesta. Prueba con otras palabras.", true);
  return texto;
}

// "charla" es la lista de preguntas y respuestas anteriores: [{ pregunta, respuesta }].
// Lanza un Error con un mensaje para mostrar si ningún modelo responde.
export async function preguntarIA(pregunta, charla, persona, pagos, hoy) {
  const turno = (role, text) => ({ role, parts: [{ text }] });
  const contenido = {
    systemInstruction: { parts: [{ text: instrucciones(persona, pagos, hoy) }] },
    contents: [
      ...charla.slice(-5).flatMap((c) =>
        [turno("user", ocultarNumeros(c.pregunta)), turno("model", c.respuesta)]),
      turno("user", ocultarNumeros(pregunta))
    ]
  };
  let ultimo;
  for (const modelo of MODELOS) {
    try {
      return await pedir(modelo, contenido);
    } catch (error) {
      ultimo = error;
      if (!error.otro) break;
    }
  }
  throw ultimo;
}
