# Pagos RUC Familia

App web para recordar, abrir y registrar el pago mensual del RUC de papá y mamá.

## 1. Objetivo

Con pocos toques, desde el celular:

1. Ver cuántos días faltan para el vencimiento de cada RUC.
2. Tocar **Pagar** y abrir SUNAT lo más cerca posible del formulario.
3. Marcar el mes como pagado y consultar el historial.

El inicio de sesión, el formulario y el pago con Yape ocurren **en la web de SUNAT**, no dentro de esta app.

## 2. Reglas que no se rompen

- No pedir, guardar ni transmitir la Clave SOL, el usuario SOL, datos de Yape ni tarjetas.
- No guardar el RUC completo: solo el último dígito.
- No automatizar clics dentro de SUNAT ni mostrar SUNAT en un iframe.
- No imitar el logo ni el diseño de SUNAT o Yape. Mostrar "App personal, no oficial".
- "Pagado" significa que el usuario lo marcó. La app no lo verifica con SUNAT.
- Si falta la fecha de un periodo, avisar. Nunca inventarla ni calcularla.

## 3. Tecnología

- HTML, CSS y JavaScript puro, sin frameworks ni paso de compilación.
- PWA: `manifest.webmanifest` y `sw.js`, para instalarla en la pantalla principal.
- Datos en `localStorage`, separados en cada celular.
- Publicación con HTTPS, por ejemplo en GitHub Pages.

```text
pagos-ruc/
├── index.html
├── css/estilos.css
├── js/
│   ├── android.js        # conexión con la app Android
│   ├── app.js            # interfaz y eventos
│   ├── config.js         # enlace a SUNAT y pasos
│   ├── cronograma.js     # fechas oficiales
│   ├── fechas.js         # días restantes y estados
│   ├── consulta.js       # explica el resultado de la consulta de SUNAT
│   ├── preguntas.js      # respuestas con los datos de la app
│   ├── recordatorio.js   # archivo .ics para el calendario
│   └── almacenamiento.js # leer, guardar y revisar copias
├── icons/                # 192x192 y 512x512
├── android/              # app Android con el widget
├── manifest.webmanifest
└── sw.js
```

## 4. Pantallas

### Inicio

Una tarjeta por persona, con:

- Nombre y periodo pendiente más antiguo (por ejemplo, "Diciembre 2026").
- Fecha de vencimiento y días restantes.
- Estado con color **y** texto.
- Botón grande **Pagar** y botón **Ya pagué**.

| Estado | Condición | Color |
| --- | --- | --- |
| Pagado | Marcado por el usuario | Verde |
| Al día | Faltan más de 7 días | Azul |
| Por vencer | Faltan de 0 a 7 días | Ámbar |
| Vencido | La fecha ya pasó y no está pagado | Rojo |
| Sin fecha | El periodo no está en el cronograma | Gris |

### Faltan

Por cada RUC, los meses sin pagar:

- Resumen: cuántos pagos vencidos faltan y desde qué mes.
- Lista de meses, separada en vencidos, sin fecha conocida y todavía a tiempo.
- Se cuenta desde el primer mes de la primera consulta en SUNAT hasta el mes actual. Las consultas siguientes solo agregan meses anteriores. Si hay mes de activación, los meses anteriores no se muestran ni se cuentan.

### Pagar

1. Mostrar de quién es el pago y el periodo.
2. Mostrar los pasos (sección 6).
3. Botón **Abrir SUNAT**, en una pestaña nueva con `rel="noopener noreferrer"`.
4. Al volver, preguntar "¿Ya terminaste el pago?".

### Meses de cada persona

Se abre con **Ver meses**, en Inicio.

1. Botón para abrir la "Consulta general" de SUNAT.
2. Checklist por año (2026 y 2027). Al elegir un año salen sus 12 meses. Con **Editar** aparecen las casillas para marcarlos.

### Preguntas

- Se abre con **Preguntas**, junto al nombre.
- Son preguntas frecuentes fijas. Se responden con los datos de la app (`js/preguntas.js`), sin inteligencia artificial, sin claves y sin internet.

### Checklist y extensión

- Los meses que nadie consultó salen como "Sin revisar" y no cuentan como faltantes. Se guardan en `sinRevisar`, dentro de cada persona.
- La extensión de navegador (`manifest.json` y carpeta `extension/`) reconoce el resultado de la "Consulta general" y muestra un panel con dos opciones: **Quedarme aquí**, que no hace nada, y **Analizar a detalle**, que lo explica ahí mismo y actualiza la checklist de la app.
- La extensión solo lee. No hace clics, no llena campos, no funciona en la página de inicio de sesión y no envía nada por internet. Del RUC conserva el último dígito.
- En el celular no hay extensión: se copia el resultado de SUNAT y se toca **Pegar resultado de SUNAT**. Si ya se dio permiso y SUNAT se abrió desde la app hace menos de 30 minutos, se lee solo al volver. El texto copiado no se guarda ni se envía.
- La extensión se conecta sola a las pestañas de la app que ya estaban abiertas. La pantalla de meses dice si está conectada.
- Si la persona desmarca un mes, solo se vuelve a marcar si una consulta de SUNAT muestra su pago.
- Un mes que SUNAT muestra pero no se pudo leer, o que es de otro formulario, queda "Sin revisar". Nunca se dice que falta. Tampoco si la copia está cortada.
- Un pago marcado desde la checklist tiene `"fechaPago": null`. Los meses desmarcados se guardan en `corregidos`.
- Instalación: `brave://extensions` o `chrome://extensions`, activar **Modo de desarrollador**, **Cargar descomprimida** y elegir la carpeta del proyecto. Solo funciona en la computadora.
- Al publicar la app, agregar su dirección en `matches` de `manifest.json`.

### Ya pagué

- Fecha de pago (hoy por defecto).
- Monto y número de operación, opcionales.
- Guardar, con opción de deshacer.

### Historial

- Filtro por persona y año.
- Meses pagados, pendientes y vencidos.
- Editar o borrar un registro, con confirmación.

### Ajustes

- Nombre, último dígito del RUC y mes de activación, por persona. El mes de activación (`activacion`) oculta los meses anteriores en toda la app; los pagos ya anotados no se borran y vuelven si se quita.
- Exportar e importar una copia de los datos en JSON.
- Recordatorio del próximo pago de cada persona, 7 días y 1 día antes. No incluye los vencidos. En Android abre Google Calendar con el aviso escrito; en iPhone y computadora descarga un `.ics`.

### App Android y widget

- La carpeta `android/` es una app pequeña que muestra la app web publicada y agrega un widget con los días que faltan para el próximo pago de cada persona.
- Los cambios de la app web llegan solos. Solo hace falta un APK nuevo si cambia la carpeta `android/`: se sube `versionCode`, se arma con `gradlew assembleRelease` y se publica en GitHub como `pagos-ruc.apk`. Se instala encima, sin desinstalar.
- La app web le envía al widget los meses sin pagar que aún no vencen (`js/android.js`, `resumenWidget`). El widget cuenta los días por su cuenta y cambia a medianoche. Al tocarlo se abre **Pagar** con el mes de esa persona.
- SUNAT y los demás enlaces se abren en el navegador, nunca dentro de la app.
- La firma está fuera del proyecto, en la carpeta del usuario `PagosRUC-firma`. No se sube a GitHub. Sin ella no se puede actualizar la app instalada.

## 5. Cronograma

`js/cronograma.js` tiene los periodos de enero de 2023 a diciembre de 2026, copiados de las páginas oficiales. Ejemplo, según el último dígito del RUC:

| Periodo | 0 | 1 | 2 y 3 | 4 y 5 | 6 y 7 | 8 y 9 |
| --- | --- | --- | --- | --- | --- | --- |
| Nov 2026 | 17/12/2026 | 18/12/2026 | 21/12/2026 | 22/12/2026 | 23/12/2026 | 24/12/2026 |
| Dic 2026 | 18/01/2027 | 19/01/2027 | 20/01/2027 | 21/01/2027 | 22/01/2027 | 25/01/2027 |

Fuente: <https://www.sunat.gob.pe/orientacion/cronogramas/2026/cObligacionMensual2026.html>

**Pendiente:** agregar los periodos de 2027 desde el cronograma oficial (al 27/12/2026 SUNAT aún no tenía esa página). Los buenos contribuyentes tienen otras fechas, no incluidas aquí. SUNAT también puede aprobar prórrogas.

```js
// js/cronograma.js
// Un valor por dígito del RUC, del 0 al 9.
export const CRONOGRAMA = {
  "2026-11": [
    "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-21", "2026-12-22",
    "2026-12-22", "2026-12-23", "2026-12-23", "2026-12-24", "2026-12-24"
  ],
  "2026-12": [
    "2027-01-18", "2027-01-19", "2027-01-20", "2027-01-20", "2027-01-21",
    "2027-01-21", "2027-01-22", "2027-01-22", "2027-01-25", "2027-01-25"
  ]
};
```

Calcular los días comparando fechas de calendario en la zona `America/Lima`. No usar `new Date("AAAA-MM-DD")` con la hora local, porque puede correr la fecha un día.

## 6. Enlace y pasos de SUNAT

```js
// js/config.js
export const SUNAT_URL = "...";             // formulario Nuevo RUS - 1611 (exe=55.1.3.1.3)
export const SUNAT_URL_CONSULTA = "...";    // "Consulta general" de pagos (exe=12.8.1.1.2)
```

Los números `exe` se tomaron del menú de SUNAT el 27/12/2026. Falta probar que, sin sesión iniciada, pidan la cuenta y luego abran cada pantalla. Para cambiar un enlace:

1. Entrar a SUNAT hasta el formulario y guardarlo en favoritos.
2. Cerrar sesión y abrir el favorito.
3. Usarlo solo si pide la clave y luego muestra el formulario.
4. Comprobar que es del dominio `sunat.gob.pe` y que no contiene RUC, usuario, token ni identificador de sesión.

Pasos para mostrar, **si la persona está en el Nuevo RUS**:

1. Inicia sesión en SUNAT con el RUC, usuario y Clave SOL.
2. Comprueba que el formulario diga "1611 - NUEVO RUS". Si no, búscalo en el menú: "Pago y presentación de otras declaraciones", "Nuevo RUS - 1611".
3. Completa el periodo, los ingresos y las compras. Toca "Agregar a bandeja".
4. Toca "Presentar/Pagar/NPS" y elige "Tarjeta de crédito o débito".
5. Elige Yape e ingresa tu celular y el código de aprobación de la app.
6. Guarda la constancia.

**Por confirmar:** que papá y mamá estén en el Nuevo RUS. En otro régimen, el formulario y los pasos cambian.

## 7. Datos guardados

```json
{
  "version": 1,
  "personas": [
    { "id": "papa", "nombre": "Papá", "digitoRuc": null, "desde": "2026-12" },
    { "id": "mama", "nombre": "Mamá", "digitoRuc": null, "desde": "2026-12" }
  ],
  "pagos": [
    {
      "personaId": "papa",
      "periodo": "2026-12",
      "fechaPago": "2027-01-15",
      "monto": null,
      "operacion": ""
    }
  ]
}
```

El registro de `pagos` es un ejemplo: la app debe iniciar con `"pagos": []`. Solo puede haber un pago por persona y periodo.

## 8. Diseño

- Primero celular, desde 360 px de ancho.
- Letra base de 18 px y botones de al menos 48 px de alto.
- Español sencillo, sin términos técnicos.
- Buen contraste, y modo claro y oscuro.
- Una frase grande dice cómo está cada persona. Un solo botón principal por persona.
- Las listas muestran un mes por línea. Las opciones salen al tocarlo.
- Textos cortos y pasos numerados. Lo opcional va plegado.

## 9. Límites conocidos

- Una PWA no crea widgets. En Android los pone la app de la carpeta `android/`. En iPhone, los avisos se ven en el widget del calendario.
- Sin servidor, la app no puede garantizar avisos cuando está cerrada. Por eso se usa el recordatorio `.ics`.
- El historial no se comparte entre celulares. Hacerlo requiere un servidor e inicio de sesión.
- Borrar los datos del navegador borra el historial. Conviene exportar una copia.

## 10. Plan de trabajo

- [x] **Fase 1:** estructura, ajustes, cronograma, tarjetas de inicio y pagos que faltan.
- [x] **Fase 2:** flujo de pago, "Ya pagué" e historial.
- [x] **Fase 3:** exportar, importar y recordatorio `.ics`.
- [x] **Fase 4, preparación:** ícono, instalación y uso sin internet.
- [x] **Fase 4, publicación:** https://maicoleon.github.io/pagos-ruc/ (28/12/2026), con su dirección en `manifest.json`.
- [ ] **Fase 4, celulares:** instalar y probar en el celular del usuario y después en los de papá y mamá.
- [x] **App Android con widget:** carpeta `android/`, APK en las publicaciones (releases) de GitHub.
- [ ] **Después:** historial compartido.

## 11. Pruebas de aceptación

- [x] Con dígito 4, diciembre de 2026 vence el 21/01/2027.
- [x] Con esa fecha, el 14/01/2027 muestra "Por vencer" y 7 días.
- [x] El mismo 21/01/2027 muestra "Vence hoy", no "Vencido".
- [x] El 22/01/2027 sin pago muestra "Vencido".
- [x] Marcar el pago de papá no cambia el de mamá.
- [x] Al cerrar y abrir la app, los datos siguen ahí.
- [x] Un periodo sin fecha muestra un aviso y no falla.
- [x] Ninguna pantalla pide claves ni datos de pago.

## 12. Probar en Visual Studio Code

1. Crear la carpeta `pagos-ruc`, guardar este archivo dentro y abrirla en VS Code.
2. Instalar la extensión **Live Server**.
3. Cuando exista `index.html`, hacer clic derecho sobre él y elegir **Open with Live Server**.

## 13. Instrucción inicial para el asistente de código

> Lee PROYECTO.md completo. Implementa solo la Fase 1, respetando las reglas de la sección 2. Al terminar, dime cómo probarla y qué pruebas de la sección 11 ya se cumplen. No avances a la Fase 2 hasta que te lo confirme.
