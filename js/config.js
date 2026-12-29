// Enlace a SUNAT y pasos del pago.
// Cambiar el enlace solo después de probarlo como indica la sección 6 de PROYECTO.md.
// Formulario Nuevo RUS - 1611. "exe" es el número de la opción en el menú de SUNAT.
export const SUNAT_URL = "https://e-menu.sunat.gob.pe/cl-ti-itmenu2/MenuInternetPlataforma.htm?pestana=*&agrupacion=*&exe=55.1.3.1.3";

// "Consulta general" de declaraciones y pagos. Está en otro menú de SUNAT: cl-ti-itmenu.
export const SUNAT_URL_CONSULTA = "https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm?pestana=*&agrupacion=*&exe=12.8.1.1.2";

// Pasos del Nuevo RUS. En otro régimen, el formulario y los pasos cambian.
export const PASOS = [
  "Inicia sesión con el RUC, el usuario y la Clave SOL.",
  "Revisa que diga \"1611 - NUEVO RUS\".",
  "Llena el mes, los ingresos y las compras. Toca \"Agregar a bandeja\".",
  "Toca \"Presentar/Pagar/NPS\" y elige \"Tarjeta de crédito o débito\".",
  "Elige Yape. Escribe tu celular y el código de aprobación.",
  "Guarda la constancia."
];

export const AYUDA_FORMULARIO = "Búscalo en el menú: \"Pago y presentación de otras declaraciones\", \"Nuevo RUS - 1611\".";
