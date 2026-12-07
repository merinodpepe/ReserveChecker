# Prompt: ReserveChecker (web de revisión de reservas del hotel)

> Copia todo lo que hay debajo de la línea y pégalo en tu asistente de código (Claude Code, Cursor, etc.).
> Adjunta también un TSV/XLSX de ejemplo (el export "summary" del PMS).

---

## ROL

Eres un desarrollador front-end senior. Construye una web estática, sin backend, que pueda publicarse en GitHub Pages desde la raíz de este repositorio.

## CONTEXTO

Soy recepcionista de noche en un hotel boutique de Barcelona. En cada turno debo revisar todas las reservas creadas entre ayer y hoy (el turno de noche cruza la medianoche, así que "hoy" es el día en que termina el turno). Las agrupo por mes de llegada (por ejemplo todo diciembre; las del día en curso ya las reviso aparte, así que se pueden ocultar con un interruptor).

Ahora tengo que abrir cada reserva una a una en el PMS (Ulysses Suite), y tardo muchísimo. Quiero subir el export de la lista de reservas y ver todo junto, claro y ordenado, para comprobar cada reserva de un vistazo.

Tengo permiso del hotel para hacer esto. Los datos que uses para pruebas son ficticios.

## OBJETIVO

Una página donde subo un `.tsv` o `.xlsx` exportado del PMS y obtengo una vista de revisión rápida de cada reserva, ordenada por fecha de llegada y, dentro de la misma fecha, alfabéticamente por titular.

## PRIVACIDAD (requisito duro)

- Todo se procesa en el navegador. Ningún dato se envía a ningún servidor.
- Sin analíticas, sin fuentes ni scripts externos en tiempo de ejecución. Incluye las librerías en el repo (carpeta `vendor/`), por ejemplo SheetJS para leer `.xlsx`. Nada de CDN.
- No uses `localStorage`, cookies ni IndexedDB con datos de reservas. Al cerrar o recargar la pestaña, todo desaparece. Muestra un aviso visible: "Los datos no salen de tu navegador".
- Botón "Borrar datos" que limpie la memoria y la vista.
- Añade `<meta name="referrer" content="no-referrer">` y una Content-Security-Policy restrictiva (`default-src 'self'`).

## ENTRADA

Acepta `.tsv`, `.csv` y `.xlsx` (arrastrar y soltar, o botón de selección). Detecta el separador automáticamente.

Columnas del export (la fila 1 es la cabecera; **la cabecera tiene dos columnas llamadas "Alojamiento"**, así que léelas por posición):

| Pos. | Cabecera | Contenido |
|---|---|---|
| 1 | Localizador PMS | `WIL/00120168` |
| 2 | Llegada | `dd/mm/yyyy` (en xlsx puede venir como fecha) |
| 3 | Salida | `dd/mm/yyyy` |
| 4 | Estancia | número de habitaciones/unidades de la reserva |
| 5 | Noches | nº de noches |
| 6 | Titular | `Apellido , Nombre` |
| 7 | Booker | canal: `BOOKING.COM`, `SELF (DIRECTOS)`, etc. |
| 8 | Alojamiento | **tipo de habitación**: Doble, Twin, King, Doble con Balcón, Junior Suite… |
| 9 | Pensión | `Sólo Alojamiento`, etc. |
| 10 | Alojamiento | **nº de habitación asignada** (vacío si no hay) |
| 11 | Ocupación | `adultos / niños`, por ejemplo `3 / 1` |
| 12 | Total | importe, con punto decimal |
| 13 | Total pagado | importe |
| 14 | Balance | importe pendiente |
| 15 | Fecha de creación | `dd/mm/yyyy hh:mm` |
| 16 | Período de tarifa | suele venir vacío |
| 17 | Tipo | suele venir vacío |
| 18 | Estado | `Reservada`, etc. |

Parsea las fechas de forma explícita en formato europeo `dd/mm/yyyy`. Nunca uses `new Date(string)`. Tolera filas vacías, espacios sobrantes, comillas y BOM. Si falta una columna esperada, muestra un error claro en español.

## FILTRO DE TURNO

- Filtro por **fecha de creación**, con un rango por defecto de "ayer 00:00 → ahora" calculado con la fecha del dispositivo. Pueden cambiarse a mano.
- Filtro por mes de llegada (pestañas o selector: Todos / Diciembre / Enero…).
- Interruptor "Ocultar llegadas de hoy".
- Buscador por titular o localizador.
- Contadores visibles: nº de reservas mostradas y nº con alertas.

## LO QUE DEBE MOSTRAR DE CADA RESERVA

Cada reserva es una fila o tarjeta compacta, legible de un vistazo, con:

1. Localizador (con botón de copiar al portapapeles, para pegarlo en el buscador del PMS).
2. Titular, normalizado: `Apellido, Nombre` con mayúsculas bien puestas (corrige `fino , Wayne` o `ALFERAIH , GHADAH`).
3. Canal/compañía, con una etiqueta de color (Booking, Directo, otros).
4. Check-in → check-out, noches, y día de la semana.
5. Ocupación: **adultos y niños** por separado, con iconos.
6. Tipo de habitación y **nº de habitación asignada** (o un aviso si falta).
7. Precio: Total, Pagado y Balance. Etiqueta "Pagada" en verde si el balance es 0, y "Pendiente X €" en ámbar si no.
8. Estado y hora de creación.

## REGLAS DE NEGOCIO Y ALERTAS

Muestra una insignia de alerta, con el motivo escrito, en cada reserva que incumpla algo. Un panel resumen arriba lista todas las alertas, con clic para saltar a la reserva.

1. **Habitación sin asignar.** Toda reserva debe tener habitación asignada, **excepto** las de tipo `Doble` (sin balcón). Las `Doble con Balcón` **sí** deben estar asignadas. Importante: `Doble con Balcón` no es `Doble`; compara el texto completo, no con `includes`.
2. **ALERTA: Twin con una sola persona.** Si el tipo es `Twin` (o "dos camas") y la ocupación es 1 adulto, 0 niños, genera una alerta roja, la de mayor prioridad, con el texto "Twin con 1 persona: cambiar a Doble. NO cambiar el precio". Va la primera en el panel resumen y la reserva se resalta en rojo. Incluye una casilla "Hecho" para marcarla como resuelta (solo en memoria).
3. **Ocupación incoherente con la habitación.** Avisa (en ámbar, solo informativo) si adultos+niños supera la capacidad típica, por ejemplo 3/2 en una `Doble`. En el ejemplo, `Deschamps` tiene 3 adultos + 2 niños en una Doble. Haz que las capacidades sean un objeto de configuración fácil de editar.
4. **Estancia > 1.** Si "Estancia" es mayor que 1 (varias habitaciones), muéstralo bien visible: "2 habitaciones". Comprueba que la ocupación y el precio se refieren al total de la reserva.
5. **Pago.** Si Balance > 0, indícalo. Si Total pagado > Total, alerta de incoherencia.
6. **Precio por noche.** Calcula Total ÷ noches (÷ habitaciones si aplica) y muéstralo. Resáltalo si es muy bajo o muy alto respecto a la mediana del propio lote (umbral configurable), porque puede indicar un error de tarifa.
7. **Fechas incoherentes.** Salida ≤ llegada, o noches distintas de salida − llegada: alerta.
8. **Duplicados potenciales.** Mismo titular y mismas fechas en más de una reserva: alerta.

Cada regla está en una función pura, con pruebas, en un archivo propio (`rules.js`) para que pueda añadir más reglas sin tocar la interfaz.

## ORDEN

Orden fijo y estable: llegada ascendente, luego titular alfabético sin distinguir mayúsculas ni tildes (`localeCompare('es', {sensitivity:'base'})`), luego localizador. Agrupa con cabeceras de mes ("Diciembre 2026") y, dentro, de día ("Mar 8 dic").

## DISEÑO

- Estética parecida a un PMS: barra superior azul `#1a73c8`, fondo gris muy claro, tabla limpia con filas finas, tipografía sans-serif del sistema, enlaces de localizador en azul. Se parece al PMS, pero no es una copia.
- Optimizado para uso nocturno y rápido: modo oscuro opcional (respeta `prefers-color-scheme`), texto grande, buen contraste, filas altas y fáciles de tocar.
- Dos vistas con un interruptor: **Tabla** (densa, tipo PMS) y **Tarjetas** (más legible).
- Responsive y funcional en escritorio y móvil. Teclado accesible, etiquetas ARIA, foco visible.
- Toda la interfaz en **español**.
- Estado vacío claro con instrucciones de subida, y un botón "Cargar datos de ejemplo" con 3 o 4 reservas ficticias.
- Botón para exportar la vista filtrada a CSV, y botón de imprimir (con CSS `@media print` limpio).

## RESTRICCIONES TÉCNICAS

- HTML + CSS + JavaScript vanilla (módulos ES). Sin frameworks, sin paso de compilación, sin dependencias de runtime fuera de `vendor/`.
- Estructura mínima:
  ```
  index.html
  css/styles.css
  js/app.js        (UI)
  js/parser.js     (TSV/CSV/XLSX → objetos)
  js/rules.js      (reglas de negocio puras)
  js/format.js     (fechas, moneda, nombres)
  vendor/xlsx.full.min.js
  tests/           (pruebas con Node, sin framework: node --test)
  README.md
  ```
- Funciona abriendo `index.html` en local y publicado en GitHub Pages (rutas relativas, nada de rutas absolutas).
- Moneda en formato `es-ES` (`1.234,50 €`).
- Maneja con elegancia: archivo vacío, formato no reconocido, columnas movidas, miles de filas (renderiza sin bloquear).

## CÓMO TRABAJAR

1. Empieza por `parser.js` y `rules.js` con pruebas, usando el export de ejemplo adjunto. Verifica que de las 15 reservas de ejemplo salen estas alertas:
   - `WIL/00120255` (Twin, 1 adulto, hab. 102) → cambiar a Doble sin tocar el precio.
   - `WIL/00120241` (Doble, 3 adultos + 2 niños, Estancia 2) → ocupación a revisar.
   - Ninguna Doble sin habitación debe dar alerta de "sin asignar".
2. Construye la interfaz y comprueba el resultado de verdad en un navegador, con capturas en escritorio y móvil, antes de dar nada por terminado.
3. Escribe un `README.md` corto en español con: cómo usarla, cómo exportar del PMS, cómo activar GitHub Pages (Settings → Pages → Deploy from branch → `main` / root) y cómo ajustar las reglas.
4. Haz commits pequeños y claros. No pidas confirmaciones intermedias: toma decisiones razonables y anótalas en el README.

## CRITERIOS DE ACEPTACIÓN

- [ ] Subo el export de ejemplo y veo las 15 reservas ordenadas, sin errores en consola.
- [ ] Las alertas de la sección "Reglas" salen exactamente donde deben.
- [ ] Ninguna petición de red tras cargar la página (comprobable en la pestaña Network).
- [ ] Recargar la página borra todo.
- [ ] Se ve bien y se usa cómodamente en móvil y en escritorio.
