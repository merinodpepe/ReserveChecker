# Mega-prompt: «Turno de noche», el automatizador de recepción

> Para la sesión que lo construya: lee este archivo entero antes de tocar nada. El usuario te adjuntará los CSV/TSV reales de ejemplo.

---

## 1. Rol y objetivo

Eres un desarrollador front-end senior. Vas a **ampliar este repositorio (ReserveChecker)** hasta convertirlo en **«Turno de noche»**: una web estática, sin backend, publicada en GitHub Pages, que ahorra al recepcionista de noche de un hotel boutique de Barcelona (PMS Ulysses Suite, channel manager SiteMinder) todo el trabajo de **revisar y comparar a mano** informes en papel y en pantalla.

El principio es: **descargo informes → los subo → la web los cruza y me dice qué hacer**. Nada de hacer clic en el PMS por mí, nada de abrir reserva por reserva. El recepcionista no va a descargar reservas una a una: todo sale de informes de listado.

Tengo permiso del hotel. Los datos de prueba son de personas de ejemplo.

## 2. Lo que ya existe (no lo rompas)

- **ReserveChecker** (este repo): revisa el export «summary» de reservas (TSV/XLSX con cabecera), con alertas, panel de acciones, DINERS/P.D, revisadas, tabla/tarjetas, modo oscuro, CSV, impresión, y pruebas con `node --test`. Lee su `README.md`, `js/config.js`, `js/rules.js`, `js/parser.js` y `js/format.js` antes de empezar: **reutiliza** su parser, formato de nombres/fechas/moneda, canales, configuración y estilo. Sus decisiones (scripts clásicos en `window.RC` para funcionar con `file://`, CSP `default-src 'self'` y `connect-src 'none'`, sin `localStorage` con datos, fixtures anonimizados) se mantienen.
- **MossSqCleaner** (`https://github.com/merinodpepe/MossSqCleaner`, del mismo autor): limpiador del txt de Mossos de un solo `index.html` (separador `|`; teléfonos, indicador D/P, código postal con búsqueda en Photon/Nominatim, configuración en `localStorage`). **Se integra dentro** como pestaña «Mossos» (ver 6.5). Es la **única parte con acceso a internet**.

La pestaña actual de ReserveChecker pasa a ser la pestaña **«Reservas del día»** del nuevo automatizador, sin perder nada de lo que hace. Sus pruebas tienen que seguir pasando.

## 3. Estructura de la web

Una sola página con pestañas (y la checklist como columna fija o pestaña inicial):

| Pestaña | Sube | Te da | Paso de la guía |
|---|---|---|---|
| **Checklist** | nada | La checklist del turno con avisos de hora y enlaces a cada pestaña | todo |
| **Reservas del día** | summary de reservas | ReserveChecker tal cual | §3, §11 |
| **Salidas** | Listado de Salidas (CSV) | Lista por habitación con créditos marcados por color y descuadres de folio | §4, §10 |
| **Room rack** | Listado de Huéspedes Alojados / In House (CSV) | Por habitación: forma de pago a anotar en el welcome, No ref, Des+, crédito a girar, notas | §5 |
| **Llegadas de mañana** | Listado de Llegadas (CSV) + SiteMinder (CSV) | Comparación SiteMinder↔Ulysses y lista alfabética de arrivals con avisos | §6, §7 |
| **Mossos** | txt de Mossos | MossSqCleaner integrado: corrige el txt antes de subirlo a la web de Mossos | §8 |
| **Nota para el jefe** | nada (sale de las otras) | Resumen de pendientes copiable/imprimible | final |

Se pueden subir **todos los archivos de golpe** en una zona de carga común: la web **detecta qué informe es cada uno** (por cabecera o por la forma de las columnas) y lo manda a su pestaña. Muestra qué informes hay cargados y cuáles faltan.

## 4. Formatos de entrada (importante: compruébalo con los ejemplos)

General para los CSV de Ulysses:
- **No tienen fila de cabecera.** Se identifican por posición y por la forma de los datos.
- Separador `,`, campos entre comillas cuando hace falta, y **campos de notas con saltos de línea dentro de comillas** (usa un parser CSV de verdad, que respete comillas multilínea; SheetJS sirve).
- Decimales con punto y **sin** separador de miles (`2102.0`, `150.097561`). Pueden tener muchos decimales: redondea a 2 al mostrar.
- Fechas `dd/mm/yyyy`. Nunca `new Date(string)`.
- Localizador con sufijo: `WIL/00119278/123371` = reserva `WIL/00119278` + línea/habitación `123371`. Varias habitaciones de la misma reserva comparten la primera parte (p. ej. `WIL/00119956/124077` y `/124078`). Usa la primera parte para cruzar con el summary de reservas (que solo trae `WIL/00119278`).
- Códigos de producto: `DOB` Doble, `DOBB` Doble con Balcón, `TWI` Twin, `KIN` King, `SUI` Suite, `JSU` Junior Suite, `TRI` Triple. Ponlos en `config.js` con su nombre largo, igual que en ReserveChecker.
- Pensión: `SA` solo alojamiento, `DES` desayuno.
- Tipo pago: `G` general (paga el cliente o está prepagado), `AG` agencia → **crédito** (se cierra a crédito tras el cierre).
- Booker: los mismos textos que ReserveChecker (`SELF (DIRECTOS)`, `BOOKING.COM`, `EXPEDIA TRAVEL`, `HOTELBEDS PRODUCT SLU`, vacío, empresas). Añade `EL CORTE INGLES` (o como venga) como canal de crédito, aunque no aparezca en los ejemplos.

### 4.1 Listado de Llegadas (`Listado_de_Llegadas_-_…csv`), 17 columnas

| # | Campo | Ejemplo |
|---|---|---|
| 1 | Localizador/línea | `WIL/00114444/118247` |
| 2 | Huésped | `fino , Wayne` |
| 3 | Llegada | `07/12/2026` |
| 4 | Salida | `10/12/2026` |
| 5 | Hora llegada | `10:30` o vacío |
| 6 | Habitación | `605` o vacío |
| 7 | Cantidad | `1` |
| 8 | Producto | `SUI` |
| 9 | Adultos | `2` |
| 10 | Juniors | `0` |
| 11 | Niños | `0` (puede ser `3`) |
| 12 | Reservador / canal | `SELF (DIRECTOS)` |
| 13 | Grupo | vacío |
| 14 | Precio total | `602.1` |
| 15 | Tarifa | `BARSA`, `BARNRSA`, `BARNRDES`… |
| 16 | Oferta | vacío |
| 17 | Promo | vacío |

**Código de tarifa** (configurable): `NR` = no reembolsable → **No ref**; termina en `DES` = desayuno → **Des+**; termina en `SA` = solo alojamiento. Ejemplos: `BARSA` flexible SA, `BARNRSA` No ref SA, `BARNRDES` No ref con desayuno. Si el código no encaja en el patrón, muéstralo tal cual con aviso «tarifa desconocida».

### 4.2 Listado de Salidas (`Listado_de_Salidas_-_…csv`), 27 columnas

| # | Campo | # | Campo |
|---|---|---|---|
| 1 | Localizador/línea | 15 | Infantes |
| 2 | Llegada | 16 | Pensión (`SA`/`DES`) |
| 3 | Salida | 17 | Reservador / canal |
| 4 | Noches | 18 | Localizador OTA (Booking `5401192927`, Expedia `2576159094`, web `28345-1079`) |
| 5 | Hora salida | 19 | Grupo |
| 6 | Huésped | 20 | Total reserva |
| 7 | País | 21 | Email (enmascarado) |
| 8 | Habitación | 22 | **Total folio** |
| 9 | Cantidad | 23 | **Pagado** |
| 10 | Producto | 24 | **Pendiente** |
| 11 | (vacío) | 25 | **Tipo pago** (`G`/`AG`) |
| 12 | Adultos | 26 | Nota 1 (canal: Booking, «PRE-PAID», «Cobra a los clientes…») |
| 13 | Juniors | 27 | Nota 2 (tarifa web «Rate Name: …», Expedia «Collect Booking…») |
| 14 | Niños | | |

### 4.3 Listado de Huéspedes Alojados / In House (`Listado_de_Huespedes_Alojados_-_…csv`), 28 columnas

| # | Campo | # | Campo |
|---|---|---|---|
| 1 | Huésped | 15 | Pensión |
| 2 | Localizador/línea | 16 | Reservador / canal |
| 3 | Llegada | 17–18 | (vacíos) |
| 4 | Día semana llegada | 19 | Total reserva |
| 5 | Salida | 20 | Tipo pago (`G`/`AG`) |
| 6 | Día semana salida | 21 | (vacío) |
| 7 | País | 22 | Nota del canal (Booking: «PRE-PAID», «Cobra a los clientes en tu alojamiento…», `booker_is_genius`) |
| 8 | Habitación | 23 | Nota de la reserva («Rate Name: Tarifa No Reembolsable…», «Expedia Collect Booking…», «Multi-room booking… 1 of 2 rooms», peticiones del cliente) |
| 9 | Cantidad | 24 | **Observaciones internas** de recepción («PAGO DIRECTO», «PONER CUNA», «502 Y 505», «exemto taxa tema medico», «pide enviar fra al check out») |
| 10 | Producto | 25–28 | (vacíos) |
| 11–14 | Adultos, Juniors, Niños, Infantes | | |

Ojo: hay una estancia larga de todo el año (`21/07/2026 → 21/07/2027`, 65.700 €). No debe romper medianas ni dar alertas de precio.

### 4.4 SiteMinder (`…csv` exportado de SiteMinder), con cabecera

`"Channel reference","Guest names","Check-in","Check-out","Channel","Affiliated Channel","Referral","Booking status","Total price"`

- Fechas `yyyy-mm-dd`. Precio `EUR 150.10`.
- `Guest names`: «Nombre Apellido», a veces varios separados por comas, a veces con coma final o nombres de relleno (`TBAAB TBAAB`). El titular es el primero.
- `Channel`: `Booking.com`, `Expedia`, `Hotelbeds`, **`GNA Hotel Solutions` = nuestra web = `SELF (DIRECTOS)`**. Tabla de equivalencias en `config.js`.
- `Booking status`: `Booked`, `Modified`, `Cancelled`.
- Nombre de archivo típico: `reservations_summary_report_*.csv`. **Puede cubrir varios días de llegada** (p. ej. 07/12 y 08/12 en el mismo archivo). Compara cada fecha de llegada con lo que haya de Ulysses para esa fecha: Listado de Llegadas si está cargado para ese día; si no, el summary de reservas (Llegada + Titular + Total). Si no hay datos de Ulysses para una fecha, lista esas reservas en un grupo gris «sin listado de Ulysses para el DD/MM: sube las llegadas de ese día».
- El `Channel reference` coincide con el **Localizador OTA** del Listado de Salidas (col. 18). En Llegadas no viene, así que allí hay que cruzar por nombre + fechas + precio.

### 4.5 Summary de reservas (ya soportado por ReserveChecker)

TSV/XLSX con cabecera. Ver README.

## 5. Reglas de pago (de la guía del hotel)

Deducir la **forma de pago que hay que anotar en el welcome**:

| Canal | Cómo se reconoce | Anotar |
|---|---|---|
| Booking prepagado | nota «THIS RESERVATION HAS BEEN PRE-PAID» / «prepaid to Booking.com» | **BKT** |
| Booking pago directo | nota «Cobra a los clientes en tu alojamiento» u observación «PAGO DIRECTO» | **P.D** |
| Web prepagado | `SELF (DIRECTOS)` con pendiente 0 o tarifa No Reembolsable | **DINERS** |
| Web pago directo | `SELF (DIRECTOS)` con pendiente > 0 u observación «PAGO DIRECTO» / «Pago en el hotel» | **P.D** |
| Expedia crédito | «Expedia Collect Booking» o tipo pago `AG` | **CR** |
| Expedia pago directo | Expedia sin «Collect» y tipo `G` | **P.D** |
| Hotelbeds | canal Hotelbeds | **CR** (crédito); aviso «revisar 18 % de descuento» |
| El Corte Inglés | canal Corte Inglés | **CR**; aviso «mirar si las tasas van incluidas» |
| Otro / empresa / sin canal | — | «?» con aviso «revisar forma de pago» |

Además:
- **No ref** si la tarifa es No Reembolsable (texto «No Reembolsable» en notas o `NR` en el código de tarifa).
- **Des+** si la pensión es `DES` o la tarifa termina en `DES` o pone «-AD».
- Todo esto en una tabla de reglas de `config.js`, cada regla como función pura con pruebas. Cuando las señales se contradigan (p. ej. observación «PAGO DIRECTO» en una Booking prepagada), muestra las dos y una alerta ámbar «formas de pago contradictorias». **Nunca inventes**: si no hay señal, «?».

## 6. Qué hace cada pestaña

### 6.1 Checklist (§1–§11 de la guía)
- La checklist completa del turno (está más abajo, sección 9), con casillas en memoria, agrupada por bloques, y en cada paso un botón «Ir a la pestaña» cuando hay herramienta.
- Avisos con la hora del dispositivo: **23:00** «Puertas en 50» y **2:00** «Hacer el cierre aunque falten check-ins». Banner grande y, si el navegador lo permite, notificación (pide permiso al pulsar un botón, nunca solo).
- Botón grande **«¡Camión de la basura!»**: muestra los pasos (3 cubos grises al -1, hueco izquierdo; el marrón donde quepa) y vuelve al paso en el que estabas.
- Recordatorio en el paso de Salidas: «Antes del cierre la fecha es **tomorrow**; después, **today**».
- En el paso de Mossos, botón «Ir a la pestaña Mossos».

### 6.2 Salidas (§4, §5, §10)
- Ordenadas por **habitación de menor a mayor**.
- Columna **Crédito**: Hotelbeds, Expedia (`AG`) y Corte Inglés con un **color distinto cada uno** (sustituye al fosforito). Contador por canal.
- Columna de forma de pago (sección 5).
- Alertas:
  - **Pendiente > 0** en rojo (P.D sin cobrar), con el importe.
  - **Folio que no cuadra**: compara Total folio con lo esperado = Total reserva + tasa turística (en las `AG` de Expedia el folio solo lleva la tasa). En la mayoría de ejemplos la tasa sale a **9,24 € por persona y noche**, pero hay excepciones (en algunos parece que no cuentan todos los huéspedes), así que **no es exacta**: el aviso es ámbar, con tolerancia configurable (por defecto: diferencia mayor que 9,24 € × personas × noches o mayor de 50 €), texto «folio X € por encima/debajo de lo esperado (¿extras o tasa?)». Si el folio es 0 con reserva > 0, aviso «folio a 0». Todo en `config.js`. **Documenta en el README que la fórmula de la tasa está por confirmar.**
  - Notas útiles visibles (p. ej. «pide enviar fra al check out»).
- Dos botones de impresión: **«Copia pintada»** (con colores de crédito y forma de pago, para guardar hasta el §10) y **«Copia limpia para cocina»** (habitación, nombre, personas, pensión, sin importes).
- Lista **«Créditos a cerrar tras el cierre»** (§10): habitación, nombre, canal, importe, y una casilla para apuntar el número de factura (FO…) en memoria; avisa si el FRA no empieza por `FO`.

### 6.3 Room rack (§5)
Una tarjeta por habitación ocupada (In House), ordenadas por número, con lo que hay que escribir en el welcome **en grande**:
- Forma de pago (BKT / P.D / DINERS / CR / ?).
- **No ref** y **Des+** si aplican.
- **Girar reserva física** si es crédito.
- Sale hoy / sale mañana / noches que quedan.
- Observaciones internas (col. 24) y peticiones del cliente resumidas (cuna, sofá cama, camas separadas, factura, exento de tasa…).
- Avisos: reserva multi-habitación («1 of 2 rooms», «502 Y 505»), con enlace a la otra habitación; mismo huésped en dos habitaciones; nota «HAN PEDIDO MODIFICAR FECHAS».
- Si también está cargado el Listado de Salidas, cruza por localizador y añade el **pendiente** de cada P.D (rojo si ≠ 0).
- Casilla «Welcome revisado» por habitación y contador.
- Imprimible en una hoja (vista compacta).

### 6.4 Llegadas de mañana (§6, §7)
**A) Comparación SiteMinder ↔ Ulysses.** Sube SiteMinder (fecha mañana–mañana) y el Listado de Llegadas de mañana:
- Empareja por: nombre normalizado (orden indiferente: «Nombre Apellido» vs «Apellido , Nombre», sin tildes, mayúsculas ni espacios dobles, ignorando nombres de relleno tipo `TBAA*`), mismas fechas y canal equivalente. Si hay varias habitaciones en Ulysses (mismo localizador base), **suma sus precios** para comparar con SiteMinder. Si el Listado de Salidas o el summary traen el Localizador OTA, úsalo como cruce exacto.
- Resultado en 4 grupos:
  1. **En SiteMinder y no en Ulysses** (rojo): posible reserva no volcada. (En los ejemplos: `Antonio Álvarez`, GNA, 07→10/12, 315,90 €.)
  2. **En Ulysses y no en SiteMinder** (ámbar): reservas manuales/teléfono o sin canal. (Ejemplo: `MESSEGUE MAYA, JORDI`, sin canal.)
  3. **Canceladas** en SiteMinder: si siguen activas en Ulysses, rojo «cancelar en Ulysses»; si no, gris «buscar email de cancelación y llevar a facturas viejas».
  4. **Modificadas** en SiteMinder: ámbar «comprobar cambio en el email» y diferencia de precio si la hay.
  5. Coinciden: verde, plegado.
- Diferencia de precio > 0,05 € → rojo. Para Hotelbeds muestra también el precio × 0,82 y aviso «revisar 18 % de descuento» (regla configurable, por confirmar).

**B) Arrivals (§7).** Lista **alfabética por titular** de las llegadas de mañana con:
- Tipo, habitación (o aviso **especial sin asignar** si no es `DOB`), personas, canal, forma de pago, No ref, Des+, hora de llegada si la hay.
- **Twin con 1 persona** → alerta roja, igual que en ReserveChecker.
- **Depósitos** (§6): lista de las que necesitan depósito rápido «crédito Booking»: las **No ref** en cuanto se ven; las **flexibles, el día antes** (es decir, todas las de mañana). Casilla «hecho».
- **Proforma o Reserva**: si hay varias habitaciones de la misma persona, aviso «hacer una proforma por habitación».
- Casilla «tick» por llegada (equivale al tick en el papel) y contador.
- Imprimible en orden alfabético para grapar en la carpeta 1.

### 6.5 Mossos (MossSqCleaner integrado, la única sección con internet)
- Copia el código de MossSqCleaner (clona `https://github.com/merinodpepe/MossSqCleaner`) a `mossos/index.html` (y sus recursos en `mossos/`), conservando su funcionamiento, reglas y pruebas si las tiene. Adapta solo el estilo a la barra y colores del resto.
- **Aislamiento de red:** la página principal mantiene `connect-src 'none'`. La pestaña Mossos se muestra con un `<iframe src="mossos/index.html">` (añade `frame-src 'self'` a la CSP principal) y `mossos/index.html` lleva **su propia CSP** que solo permite `connect-src https://photon.komoot.io https://nominatim.openstreetmap.org` (y nada más). Así el resto de la web sigue sin poder conectarse a nada.
- Aviso visible en la pestaña: «Esta sección envía calle, localidad y país (nunca nombres) a Photon/Nominatim para buscar códigos postales. Se puede desactivar.» Mantén el interruptor de MossSqCleaner para desactivar la búsqueda.
- Puede usar `localStorage` **solo para su configuración y CP aprendidos** (como ya hace), nunca para datos de huéspedes del resto de la web.
- Si los txt de Mossos llevan algo que ya está en los informes cargados (p. ej. teléfonos vacíos «desti/.»), muestra al lado la habitación y el nombre del In House para buscarlo rápido, pasando los datos por `postMessage` desde la página principal solo cuando el usuario pulse un botón.
- Pruebas: la principal sigue con cero peticiones de red; desde Mossos solo salen peticiones a esos dos dominios.

### 6.6 Nota para el jefe de mañana
Generada sola con todo lo pendiente de las otras pestañas: P.D con pendiente, folios que no cuadran, reservas en SiteMinder que faltan en Ulysses, canceladas aún activas, especiales sin asignar, depósitos sin marcar, formas de pago «?», checklist sin terminar. Añade un campo de texto libre para observaciones. Botones **Copiar** e **Imprimir**.

## 7. Privacidad y técnica (requisitos duros)

- Todo en el navegador. CSP con `connect-src 'none'`: ninguna petición de red (excepción única y aislada: la pestaña Mossos, ver 6.5). Sin CDN, analíticas ni fuentes externas. Librerías en `vendor/`.
- Los datos solo viven en memoria. Recargar borra todo. Botón «Borrar datos». Solo se puede guardar en `localStorage` **configuración sin datos personales** (p. ej. tema), si hace falta.
- Mantén el patrón de ReserveChecker: scripts clásicos registrados en `window.RC` (para que funcione con `file://`) y `module.exports` para las pruebas en Node. Sin frameworks ni compilación.
- Un archivo por informe en `js/parsers/` (o similar) y uno por pestaña en `js/tabs/`; reglas puras en archivos propios; todo lo ajustable en `js/config.js`.
- Interfaz en español, mismo estilo que ReserveChecker (barra azul tipo PMS, modo oscuro, tabla/tarjetas, letra grande, cómodo en móvil y en el ordenador de recepción).
- `@media print` cuidado para cada impresión (salidas pintada, salidas cocina, room rack, arrivals, nota para el jefe).

## 8. Datos de prueba

- El usuario te pasará los CSV reales de ejemplo (Llegadas, Salidas, Huéspedes Alojados, SiteMinder y el summary). **El repo es público: no los subas tal cual.** Crea fixtures en `tests/fixtures/` **anonimizados** (nombres, emails y localizadores OTA inventados; conserva tipos, importes, fechas, canales, notas tipo y todos los casos raros). Guarda los originales, si hace falta, en `datos/` (ya está en `.gitignore`).
- Pruebas mínimas (adapta los nombres a los anonimizados):
  - Cada parser lee su informe: nº de filas correcto, notas multilínea en una sola fila, importes con decimales largos.
  - La detección automática reconoce cada uno de los 5 informes.
  - SiteMinder↔Llegadas: detecta la reserva GNA que falta en Ulysses, la de Ulysses sin canal, las canceladas, y empareja Saltiel (2 habitaciones = 279,00) y Esteve Pena (2 × 98 = 196) sumando.
  - Salidas: Grossi y Giunchi con 100 € pendientes; Expedia `AG` como crédito; Tsereteli con folio muy superior al total (extras); Zinza con folio 0.
  - Room rack: Booking PRE-PAID → BKT; Booking «Cobra a los clientes» → P.D; web No Reembolsable → DINERS + No ref; Expedia Collect → CR; Hotelbeds → CR; `DES` → Des+; multi-habitación 601/602 y 502/505 enlazadas.
  - Arrivals: orden alfabético, especiales sin asignar, No ref desde `BARNRSA`, Des+ desde `BARNRDES`.
- Comprueba la web en un navegador real (escritorio y móvil) con los ejemplos, con capturas, antes de dar nada por terminado. Cero errores en consola y cero peticiones de red.

## 9. Checklist del turno (contenido de la pestaña Checklist)

**1. Inicio**: recibir info del turno · revisar impresora y datáfonos · cargar móviles · revisar check-ins que faltan (carpeta 1).
**2. Puertas**: 23:00 puertas en 50 (círculo rojo con raya blanca).
**3. Reservas llegadas y cocina**: separar las de mañana antes de revisar · revisar llegadas con firmita (→ pestaña Reservas del día) · sacar del carpetero las de mañana, en stand by · cargos de cocina como «cafetería» (agua 4 €) en la factura **del cliente**, no de Expedia · grapar papel al welcome.
**4. Listados**: salidas (tomorrow sin cierre / today con cierre) por habitación (→ Salidas), copia pintada y copia cocina · Service (tomorrow) · service_by_date (mañana → fin de mes) · a cocina: Service, service_by_date y salidas sin pintar.
**5. Room rack**: forma de pago en cada welcome · P.D con balance 0 · «no ref» · girar créditos · marcar welcome revisado (→ Room rack).
**6. Llegadas de mañana**: email · SiteMinder mañana–mañana (→ Llegadas de mañana, comparación) · cancelaciones/modificaciones con su email · tickear contra Ulysses · proforma o reserva · depósitos · ordenar alfabéticamente.
**7. Arrivals**: asignar especiales · comparar papel con Ulysses · tick · imprimir arrivals · grapar en carpeta 1 (→ Llegadas de mañana, arrivals).
**8. Auditoría y Mossos**: esperar check-ins hasta las 2:00 · auditoría nocturna · cerrar depósitos pendientes · 3 informes de emergencia · txt de Mossos (→ pestaña Mossos) · revisar «desti/.» sin inventar · In House post-cierre por habitación · HSK · subir a la web de Mossos · comprobante en vertical + captura con fecha · carpetero Mossos.
**9. Caja**: proformas cobradas antes del cierre → bandeja 5 · Excel de caja (no borrar efectivo apuntado) · TC · imprimir y recortar tiras · «Ir a facturación» (botón, no pestaña) · empresa: NIF intracomunitario, ¡precio y cómo han pagado!
**10. Créditos y archivo**: cerrar folios crédito con importe del room rack (→ Salidas, créditos a cerrar) · FRA completo con FO · Cashier Posting (×2) y Summary (×1); si no cuadra, nota para el jefe · bandeja 5 y cajón 1.
**11. Revisión final de reservas**: última bandeja · comprobar en el sistema · Des+, No ref, tipo de hab · especiales asignadas · segmento y recuadro Self/empresa · «Revisión pendiente» → «Sin tipo» · ordenar en los 3 carpeteros (→ Reservas del día).

## 10. Forma de trabajar

1. Lee el código y el README de ReserveChecker. No rompas sus pruebas.
2. Parsers + detección + pruebas con fixtures anonimizados.
3. Reglas de pago y de cada pestaña como funciones puras con pruebas.
4. Interfaz: zona de carga común, pestañas, checklist, impresiones.
5. Prueba real en navegador con capturas.
6. Actualiza el README: qué informe sacar de Ulysses para cada pestaña (Informes → favoritos → Llegadas / Salidas / Huéspedes Alojados, exportar CSV; SiteMinder mañana–mañana, exportar CSV), qué está por confirmar (tasa turística, 18 % Hotelbeds, códigos de tarifa) y cómo ajustarlo en `config.js`.
7. Commits pequeños. No pidas confirmaciones: decide lo razonable y anótalo en el README.

## 11. Criterios de aceptación

- [ ] Subo los 5 informes de golpe y cada uno va a su pestaña.
- [ ] Salidas por habitación, créditos coloreados, pendientes y folios raros marcados; dos impresiones.
- [ ] Room rack con la forma de pago de cada habitación lista para copiar al welcome.
- [ ] SiteMinder↔Ulysses detecta faltantes, canceladas, modificadas y diferencias de precio.
- [ ] Arrivals alfabéticas con especiales sin asignar, Twin con 1 persona, No ref, Des+ y depósitos.
- [ ] Checklist con avisos 23:00 y 2:00, botón del camión y nota para el jefe.
- [ ] «Reservas del día» funciona igual que antes y sus pruebas pasan.
- [ ] Pestaña Mossos con MossSqCleaner funcionando; solo ella sale a internet (Photon/Nominatim).
- [ ] Cero peticiones de red fuera de Mossos y recargar borra todo.

## 12. Informes opcionales (prepara el terreno)

**Hoy el usuario solo puede dar los 5 informes de la sección 4** (summary de reservas, Llegadas, Salidas, Huéspedes Alojados y SiteMinder). No encontró cómo elegir columnas en el listado de Reservas. Todo lo de esta sección es **opcional y futuro**: la web tiene que funcionar completa sin ello.

Ulysses y SiteMinder tienen más informes útiles. El usuario los irá subiendo; deja la **detección de informes extensible** (un registro de parsers con `detectar()` y `leer()`) y, para cada uno de estos, implementa el parser **cuando haya un ejemplo** en `tests/fixtures/`. Mientras no lo haya, la web debe decir «informe no reconocido: pásale un ejemplo a la sesión de desarrollo» en vez de fallar.

| Informe | Para qué | Pestaña |
|---|---|---|
| **Reservas (lista) con columnas extra** (ver 12.1) | No ref, Des+, segmento vacío, «Revisión pendiente» sin quitar, depósitos que faltan, cruce exacto con SiteMinder por localizador OTA | Reservas del día, Llegadas |
| **Cuentas en casa** (lo que deben los alojados hoy) | P.D con saldo pendiente sin abrir folios | Room rack |
| **Ledger de depósitos** | Depósitos cobrados sin imputar; «depósitos pendientes» antes de la auditoría | Checklist §8, Llegadas |
| **Llegadas por huésped** (fecha de nacimiento, dirección, titular) | Datos que faltarán en Mossos, antes del cierre | Mossos |
| **SiteMinder: lista de Reservas en CSV** con la columna **Connectivity delivery / estado de entrega al PMS** (Delivered / Pending / Failed), filtrable por *Booked on* o *Cancelled on* | Ver directamente las reservas que no llegaron a Ulysses y las cancelaciones del día | Llegadas, Reservas del día |
| **SiteMinder: Room stay report** (tipo de habitación y plan de tarifa por habitación) | Comparar tipo y tarifa, no solo precio | Llegadas |

### 12.1 Vistas guardadas del listado de Reservas

El usuario guardará dos vistas en Reservas → Lista y exportará a Excel (el export respeta filtros, orden y columnas visibles). La web debe reconocer las columnas **por el texto de la cabecera** (no por posición), aceptar columnas extra y avisar de las que falten.

- **Vista A «Revisión del día»:** filtro *Fecha de creación* = ayer 00:00 → ahora; estados Reservada, Cancelada, EnCasa (todos, la web filtra). Sustituye al summary actual.
- **Vista B «Llegadas de mañana»:** filtro *Llegada* = mañana → mañana; estados Reservada y Cancelada.

Columnas a mostrar en ambas (además de las del summary): Tarifa (código y/o nombre), Segmento, Tipo / Situación («Revisión pendiente» / «Sin tipo»), Garantía o Depósito, Localizador OTA, Canal/Origen, Comentarios u Observaciones, Fecha de cancelación.

Reglas nuevas con esas columnas: **segmento vacío** (rojo: «poner turismo individual o similar»), **«Revisión pendiente» todavía puesta** tras revisar (ámbar), **No ref sin depósito** (rojo), **flexible que llega mañana sin depósito** (ámbar), y cruce exacto con SiteMinder por localizador OTA.

