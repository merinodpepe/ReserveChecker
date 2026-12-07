# Prompt: ReserveChecker (web de revisión de reservas del hotel)

> Pega todo esto en tu asistente de código (Claude Code, Cursor, etc.) y adjunta los TSV/XLSX de ejemplo (exports "summary" del PMS).

---

## ROL

Eres un desarrollador front-end senior. Construye una web estática, sin backend, publicable en GitHub Pages desde la raíz de este repositorio.

## CONTEXTO

Soy recepcionista de noche en un hotel boutique de Barcelona (PMS: Ulysses Suite). En cada turno reviso todas las reservas creadas desde ayer hasta hoy (el turno cruza la medianoche). Para cada una compruebo precio, canal, check-in/check-out, adultos y niños, tipo de habitación y si tiene habitación asignada.

Hoy tengo que abrir cada reserva una a una en el PMS y tardo muchísimo. Quiero subir el export de la lista de reservas y revisarlas todas de un vistazo.

Tengo permiso del hotel para hacer esto. Los datos de prueba son ficticios.

## OBJETIVO

Una página donde subo uno o varios `.tsv`, `.csv` o `.xlsx` y veo todas las reservas ordenadas por fecha de llegada, y a igual fecha alfabéticamente por titular, agrupadas por mes.

Flujo de uso: cada día que toca subo solo las reservas creadas ese día (no un archivo por mes). La web las ordena y agrupa sola. Debe aceptar **varios archivos a la vez** y combinarlos en memoria. Si un localizador aparece repetido, gana la fila del archivo más reciente (el último subido).

## LO IMPORTANTE (diseño "de una pasada")

Lo que más necesito ver sin esfuerzo, por orden de prioridad:

1. **Qué tengo que hacer.** Panel superior "Acciones pendientes" con contadores por tipo de alerta (ver Reglas). Al pulsar uno se filtra la lista. Las alertas de acción van en rojo y las informativas en ámbar.
2. **Cuándo llega y cuántas noches** (llegada → salida, noches reales, día de la semana).
3. **Habitación:** tipo y número asignado, o un aviso grande si falta.
4. **Personas:** adultos y niños.
5. **Pago:** etiqueta `DINERS` o `P.D` (ver Reglas) y el importe.
6. **Canal** y **desayuno incluido**.

Todo lo demás (localizador, hora de creación, tarifa, etc.) va en un segundo plano (gris, pequeño o en un detalle desplegable).

Cada reserva tiene una casilla **"Revisada"** (solo en memoria) y un contador visible "Revisadas 12 / 40" para saber cuánto me falta del turno.

## PRIVACIDAD (requisito duro)

- Todo se procesa en el navegador. Ningún dato se envía a ningún servidor.
- Sin analíticas, sin fuentes ni scripts externos en tiempo de ejecución. Incluye las librerías en `vendor/` (por ejemplo SheetJS para `.xlsx`). Nada de CDN.
- No uses `localStorage`, cookies ni IndexedDB con datos de reservas. Al cerrar o recargar la pestaña, todo desaparece. Aviso visible: "Los datos no salen de tu navegador".
- Botón "Borrar datos" que limpie memoria y vista.
- `<meta name="referrer" content="no-referrer">` y una Content-Security-Policy restrictiva (`default-src 'self'`).

## ENTRADA

Acepta `.tsv`, `.csv` y `.xlsx` (arrastrar y soltar o botón). Detecta el separador. La fila 1 es la cabecera. **Hay dos columnas llamadas "Alojamiento"**, así que léelas por posición:

| Pos. | Cabecera | Contenido |
|---|---|---|
| 1 | Localizador PMS | `WIL/00120168` |
| 2 | Llegada | `dd/mm/yyyy` (en xlsx puede venir como fecha) |
| 3 | Salida | `dd/mm/yyyy` |
| 4 | Estancia | **nº de habitaciones** de la reserva (1, 2, 3, 5, 7…) |
| 5 | Noches | **noches-habitación** (= noches reales × habitaciones; ver nota) |
| 6 | Titular | `Apellido , Nombre` |
| 7 | Booker | canal (ver Canales) |
| 8 | Alojamiento | **tipo de habitación** |
| 9 | Pensión | `Sólo Alojamiento` o `Alojamiento y Desayuno` |
| 10 | Alojamiento | **nº de habitación asignada** (vacío si no hay) |
| 11 | Ocupación | `adultos / niños`, por ejemplo `3 / 1` |
| 12 | Total | importe |
| 13 | Total pagado | importe |
| 14 | Balance | importe pendiente |
| 15 | Fecha de creación | `dd/mm/yyyy hh:mm` |
| 16 | Período de tarifa | casi siempre vacío; a veces `Dia` |
| 17 | Tipo | casi siempre vacío; a veces `Revisión Pendiente` |
| 18 | Estado | ver Estados |

### Particularidades de los datos reales (importante)

- **Importes:** coma como separador de miles y punto decimal: `2,073.12`. Quita las comas antes de convertir. En `.xlsx` pueden venir ya como número.
- **Noches:** la columna "Noches" cuenta noches-habitación. Ejemplo: 4 noches con 3 habitaciones aparece como `12`. Las **noches reales** son `Salida − Llegada`. El precio por noche y habitación es `Total ÷ Noches`. No des alerta por la diferencia entre "Noches" y `Salida − Llegada`: es normal y a veces no cuadra del todo (por ejemplo con tarifa `Dia`).
- **Fechas:** formato europeo `dd/mm/yyyy`. Nunca `new Date(string)`. Hay llegadas hasta 2027, así que agrupa por mes y año.
- **Titular:** a veces hay espacios sobrantes (`MAYA , JORDI `), doble espacio, falta el espacio antes de la coma (`García Rodríguez, Maria Fernanda`), o el titular es una empresa (`BV , Areal`). Normaliza espacios y mayúsculas (`ALFERAIH , GHADAH` → `Alferaih, Ghadah`; `fino , Wayne` → `Fino, Wayne`). Para ordenar y para detectar duplicados, compara sin tildes ni mayúsculas.
- Tolera filas vacías, comillas, BOM y celdas con espacios. Si falta una columna esperada, error claro en español.

### Estados (columna 18)

- `Reservada`: activa. Se aplican todas las reglas.
- `EnCasa` y `CheckedOut`: informativas. Fila en gris, con etiqueta, sin alertas.
- `Cancelada`: fila tachada en gris, **oculta por defecto** con interruptor "Mostrar canceladas", sin alertas. Si la columna Tipo dice `Revisión Pendiente`, muéstralo como etiqueta.
- Cualquier otro estado: trátalo como informativo y muéstralo tal cual.

### Canales (columna 7)

Normaliza a mayúsculas y reconoce, con etiqueta de color:

- `SELF (DIRECTOS)` → **Directo**
- `BOOKING.COM` → **Booking**
- `EXPEDIA TRAVEL` → **Expedia**
- `HOTELBEDS PRODUCT SLU` → **Hotelbeds**
- vacío → **Sin canal**
- cualquier otro (`DISTILLERIA F.LLI CAFFO, SRL`, `Areal BV`…) → **Empresa/Agencia**, mostrando el nombre
- Todo esto en un objeto de configuración para añadir canales fácilmente.

Si "Período de tarifa" es `Dia`, muéstralo como etiqueta "Tarifa Dia" (en los ejemplos son reservas de varias habitaciones por un día o varios).

## PAGO (etiquetas)

- Canal **Directo** y Balance = 0 → etiqueta verde **`DINERS`**.
- Canal **Directo** y Balance > 0 → etiqueta ámbar **`P.D`**, con el importe pendiente.
- **Booking, Expedia, Hotelbeds, Empresa y Sin canal:** no pongas etiqueta de pago ni deduzcas nada. Muestra Total y Pagado en gris neutro. Con Booking no se puede saber el estado de pago por el export.
- Las reglas de pago están en un objeto de configuración editable (`PAGO_POR_CANAL`).

## REGLAS DE NEGOCIO Y ALERTAS

Cada regla es una función pura, con pruebas, en `rules.js`. Cada reserva muestra sus alertas con el motivo escrito y el panel superior las cuenta. Solo se evalúan reservas `Reservada`, salvo que se indique lo contrario.

**Rojas (acción):**

1. **Twin con 1 persona.** Tipo `Twin` y ocupación `1 / 0`. Texto: "Twin con 1 persona: cambiar a Doble. NO cambiar el precio". Es la alerta de mayor prioridad: va la primera en el panel, la fila se resalta y tiene casilla "Hecho". (`1 / 1`, es decir 1 adulto y 1 niño, no cuenta.)
2. **Habitación sin asignar.** Toda reserva debe tener habitación asignada **excepto** las `Doble` (sin balcón). `Doble con Balcón` **sí** debe tenerla. Compara el texto completo del tipo, no con `includes`. Aplica también a Suite, Junior Suite, King, Twin y Triple. Que una `Doble` tenga habitación asignada no es un error.
3. **Varias habitaciones, pocas asignadas.** Si Estancia > 1 y el tipo no es `Doble`, el export muestra un solo número de habitación (por ejemplo 3 King y solo `401`). Avisa: "3 habitaciones, solo se ve 1: revisar en el PMS".
4. **Habitación repetida.** Dos reservas activas con el mismo número de habitación y fechas que se solapan (la salida de una es la llegada de otra no es solapamiento).
5. **Fechas imposibles.** Salida ≤ llegada.
6. **Pagado de más.** Total pagado > Total.

**Ámbar (informativas):**

7. **Ocupación mayor que la capacidad.** Personas > capacidad × Estancia. Capacidades iniciales editables: Doble 2, Doble con Balcón 2, Twin 2, King 2, Triple 4, Junior Suite 4, Suite 4. Ejemplo: `Deschamps`, 3 adultos + 2 niños en 2 Dobles (capacidad 4).
8. **Varias habitaciones.** Etiqueta "N habitaciones" siempre visible cuando Estancia > 1.
9. **Mismo huésped, varias reservas.** Mismo titular (normalizado) con reservas encadenadas o solapadas. Ejemplo: `LIU, YEAI` tiene 22/12→03/01 y 03/01→10/01 en la 404: "Estancia partida en 2 reservas".
10. **Cancelada y nueva del mismo titular.** Si hay una reserva cancelada y otra activa con el mismo titular (por ejemplo cambio de Doble a Twin): "Sustituye a la cancelada WIL/…". Compara sin tildes ni mayúsculas (`José`/`JOSE`).
11. **Precio por noche raro.** `Total ÷ Noches` muy por debajo o por encima de la mediana del propio tipo de habitación en el lote (umbral configurable). Ignora lotes con menos de 5 reservas del mismo tipo.
12. **Desayuno incluido.** Etiqueta 🍳 cuando la pensión es `Alojamiento y Desayuno`, con el nº de personas. Es informativa, no una alerta.
13. **Llegada ya pasada.** Si Llegada < hoy y el estado es `Reservada`: "Llegada pasada, ¿no-show?".

Que cada alerta sea un tipo con `id`, `nivel` (rojo/ámbar), `prioridad` y `texto`, para añadir más sin tocar la interfaz.

## FILTROS Y ORDEN

- **Orden fijo y estable:** llegada ascendente → titular (`localeCompare('es', {sensitivity:'base'})`) → localizador.
- Cabeceras de mes ("Diciembre 2026") y de día ("Mar 8 dic"). Muestra los meses como pestañas o selector (Todos / Diciembre / Enero…).
- Interruptor "Ocultar llegadas de hoy" (las reviso aparte).
- Filtro opcional por fecha de creación (por defecto sin filtrar, porque subo solo lo que toca).
- Interruptores: "Solo con alertas", "Mostrar canceladas", "Ocultar revisadas".
- Buscador por titular o localizador.
- Contadores: reservas mostradas, con alertas, revisadas.

## DISEÑO

- Estética parecida a un PMS, sin copiarlo: barra superior azul `#1a73c8`, fondo gris muy claro, filas finas, tipografía sans-serif del sistema, localizador en azul.
- Rápido de leer de noche: modo oscuro opcional (respeta `prefers-color-scheme`), texto grande, buen contraste, filas altas.
- Dos vistas con interruptor: **Tabla** (densa, tipo PMS) y **Tarjetas** (más legible).
- Botón de copiar el localizador al portapapeles, para pegarlo en el buscador del PMS.
- Responsive (escritorio y móvil), accesible con teclado, ARIA y foco visible.
- Toda la interfaz en español.
- Estado vacío claro con instrucciones y botón "Cargar datos de ejemplo" (3 o 4 reservas ficticias).
- Exportar la vista filtrada a CSV, e imprimir con `@media print` limpio.

## RESTRICCIONES TÉCNICAS

- HTML + CSS + JavaScript vanilla (módulos ES). Sin frameworks, sin compilación, sin dependencias de runtime fuera de `vendor/`.
- Estructura mínima:
  ```
  index.html
  css/styles.css
  js/app.js        (UI)
  js/parser.js     (TSV/CSV/XLSX → objetos)
  js/rules.js      (reglas puras)
  js/format.js     (fechas, moneda, nombres, canales)
  js/config.js     (capacidades, canales, pagos, umbrales)
  vendor/xlsx.full.min.js
  tests/           (node --test, sin framework)
  README.md
  ```
- Funciona abriendo `index.html` en local y en GitHub Pages (rutas relativas).
- Moneda en formato `es-ES` (`1.234,50 €`).
- Maneja con elegancia: archivo vacío, formato no reconocido, columnas movidas, cientos de filas, varios archivos a la vez.

## CÓMO TRABAJAR

1. Empieza por `parser.js` y `rules.js` con pruebas, usando los exports de ejemplo adjuntos. Comprueba al menos esto con el ejemplo grande (88 filas):
   - Alerta Twin con 1 persona solo en `WIL/00120255` y `WIL/00120249`. No en `WIL/00119906` (CheckedOut) ni en `WIL/00120240` (1 adulto + 1 niño).
   - Ninguna `Doble` sin habitación da alerta. Las `Cancelada` sin habitación (`WIL/00119984`, `WIL/00120001`) tampoco.
   - Alerta de habitaciones pendientes en `WIL/00119950` (3 King, solo 401) y `WIL/00120087` (2 Twin, solo 204).
   - Ocupación excedida en `WIL/00120241`.
   - Estancia partida en `WIL/00119911` y `WIL/00119912` (LIU, YEAI).
   - Importes con miles (`2,073.12`) se leen bien y `Noches` no da falsas alertas en reservas de varias habitaciones.
   - `DINERS` y `P.D` solo en reservas Directo. Booking sin etiqueta de pago.
2. Construye la interfaz y comprueba en un navegador real, con capturas en escritorio y móvil, antes de dar nada por terminado.
3. `README.md` corto en español: uso, cómo exportar del PMS, activar GitHub Pages (Settings → Pages → Deploy from branch → `main` / root) y cómo ajustar reglas y canales.
4. Commits pequeños. No pidas confirmaciones: toma decisiones razonables y anótalas en el README.

## CRITERIOS DE ACEPTACIÓN

- [ ] Subo uno o varios exports y veo todas las reservas ordenadas y agrupadas por mes, sin errores en consola.
- [ ] El panel de acciones cuenta bien cada alerta y filtra al pulsarlo.
- [ ] Las alertas salen donde deben y no salen falsas alertas en reservas de varias habitaciones, canceladas o ya en casa.
- [ ] `DINERS` / `P.D` correctos solo para Directo.
- [ ] Ninguna petición de red tras cargar la página.
- [ ] Recargar borra todo.
- [ ] Se usa cómodamente en móvil y escritorio.
