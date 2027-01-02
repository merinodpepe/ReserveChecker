# Turno de noche (ReserveChecker)

Automatizador del turno de noche de recepción. Subes los informes del PMS (Ulysses) y de SiteMinder de golpe, la web reconoce cada uno y te va guiando por los pasos de la checklist que puede hacer por ti, avisándote solo de lo raro.

**Privacidad:** todo se procesa en tu navegador. La página principal no puede conectarse a nada (CSP `connect-src 'none'`). En `localStorage` solo se guardan preferencias de vista (tema, diseño, orientación de las hojas). Al recargar, los informes desaparecen y hay que volver a subirlos; **Borrar datos** los quita al momento.

**Marcas:** lo que marcas a mano (revisadas, encontradas, separadas, pasos de la guía, welcomes, grapadas, ticks, depósitos, facturas y observaciones) se guarda en `sessionStorage` por localizador, sin nombres de huéspedes (salvo lo que escribas tú en observaciones). Aguanta recargas y **Borrar datos**; se borra con **Borrar marcas** o al cerrar la pestaña.

**Guardar mi progreso** descarga un `.json` con esas marcas (localizadores y referencias, más las observaciones tal como se escriban) y una huella de cada reserva marcada. **Recuperar progreso** (o soltarlo junto a los informes, en cualquier orden) las vuelve a poner sin tocar los datos de los informes, y avisa de las reservas que han cambiado. Sirve para el modo incógnito, donde cerrar la ventana lo borra todo. La única excepción es la pestaña **Mossos** (ver abajo), aislada en su propio marco.

## Turno de noche: uso rápido

1. Abre la web y suelta los 5 informes en la zona de carga (o **Cargar informes**). Arriba ves cuáles están cargados y cuáles faltan.
2. La pestaña **Alertas** junta lo que hay que mirar sí o sí (reserva de SiteMinder que no está en Ulysses, P.D con tarifa no reembolsable y los rojos de las demás pestañas), ordenado por urgencia; cada una se marca como resuelta. Una reserva solo se da por ausente si está subido el Listado de Llegadas de su día.
3. La pestaña **Guía** lista solo los pasos automatizados, en orden: reservas del día (§3), salidas (§4), room rack (§5), SiteMinder ↔ Ulysses (§6), arrivals (§6–7), Mossos (§8), créditos con FRA (§10) y nota para el jefe. Cada paso muestra lo raro que ha encontrado (rojo = hay que actuar, ámbar = mirar) o «✓ Nada raro», y un botón **Ir →** a su herramienta. Marca el paso al acabar.
4. A las 23:00 (puertas en 50) y a las 2:00 (cierre) sale un aviso grande. Con **Activar avisos del navegador** también te llega como notificación.

### Qué informes exportar

| Informe | De dónde | Pestaña |
|---|---|---|
| Summary de reservas (`.tsv`/`.xlsx`, con cabecera) | Ulysses · Reservas → Lista | Reservas del día |
| Listado de Llegadas (`.csv`) | Ulysses · listados | Llegadas de mañana |
| Listado de Salidas (`.csv`) | Ulysses · listados (tomorrow antes del cierre, today después) | Salidas |
| Listado de Huéspedes Alojados / In House (`.csv`) | Ulysses · listados | Room rack |
| reservations_summary_report (`.csv`) | SiteMinder, de mañana a mañana | Llegadas de mañana + cruce en Reservas del día |
| reservations_room_stays_report (`.csv`, opcional) | SiteMinder | Cruce en Reservas del día |
| Listado de Servicios (`.csv`) | Ulysses · listados | Hojas para imprimir |
| Listado de Servicios por Fecha (`.csv`) | Ulysses · listados | Hojas para imprimir |

**«Booked on» y «modified on» de SiteMinder** (opcionales): se suben tal cual, sin renombrar. La web los reconoce por las horas, no da por «ausente en SiteMinder» lo que no sale en ellos, comprueba esas reservas contra las Llegadas de su día y avisa en Reservas del día de las modificaciones y cancelaciones de hoy.

**«Unknown»**: si un informe no sabe el nombre y otro sí, se usa el de verdad en todas las pestañas y para ordenar.

**Varios nombres**: en Reservas del día, Ordenar y las canceladas de SiteMinder, «También puede estar como» recoge las otras formas (titular y huéspedes de Ulysses y SiteMinder, y apellido y nombre girados si no está claro cuál es cuál). El buscador de Reservas del día encuentra por cualquiera.

**Llegadas de mañana → Comparación**, en las canceladas en SiteMinder que ya no están en Ulysses: la referencia del canal y el nombre en los dos órdenes, para copiar con un clic y buscar el email.

**Llegadas de mañana → Ordenar**: para ordenar por alfabeto las hojas en papel del carpetero. Dice cuál toca y por dónde está (puesto aproximado). Supone que las noches van en descendente y, dentro de una noche, la más antigua delante; las de hoy, aparte, como en la bandeja. El puesto cuenta solo las activas y, debajo, «≈» da el puesto aproximado si las canceladas siguen en la pila (hay que apartarlas) y las de un mismo huésped salen juntas, marcando la que vale. Las hechas a mano no se cuentan salvo que se diga que tienen hoja; una hoja que falta se marca «No está»: se abren todos los datos de la reserva, con una copia en A4 para imprimir (sin números de tarjeta) y «No la encuentro» para darla por perdida. «Deshacer», siempre a la vista, vuelve atrás paso a paso, también después de recargar. Basta el Listado de Llegadas; con las habitaciones de SiteMinder y el summary salen las fechas de entrada.

La pestaña **Guía de listados** de la web tiene, para cada informe, de dónde sale y sus columnas en orden. Es texto fijo en `index.html`: si cambian las columnas que lee la web, hay que cambiarlo también.

Los CSV de Ulysses no llevan cabecera: se reconocen por la forma de las columnas. Si uno no se reconoce, la web lo dice.

### Cruce con SiteMinder (pestaña Reservas del día)

Extra que no cambia las alertas de Reservas del día. Con el summary de Ulysses cargado, suelta uno o los dos informes de SiteMinder:

| Informe de SiteMinder | Qué aporta al cruce |
|---|---|
| `reservations_summary_report` | precio, estado (reservada / modificada / cancelada), canal, nombres |
| `reservations_room_stays_report` | una fila por habitación: tipo de habitación y tarifa, adultos/niños, desayuno, no reembolsable, hora de reserva y de modificación |

Qué busca: reservas que están en un sitio y no en el otro, precio, fechas, canal, nombre, nº de habitaciones, tipo de habitación, personas, desayuno y cancelaciones/modificaciones. Rojo = casi seguro un fallo; ámbar = mirar; gris = normal (p. ej. directas, que no pasan por SiteMinder).

- Cada reserva casada muestra el botón con la **referencia del canal** (Booking, Expedia, Hotelbeds…) para copiarla y buscarla en el email, y las etiquetas **No ref** y **Des+** que salen de la tarifa de SiteMinder (§11 de la guía).
- «Reservada después de la última reserva del summary» = el summary se exportó antes; no es un error.
- Los avisos también salen en la Guía (paso de reservas) y en el CSV exportado.
- Ajustable en `js/config.js`: `HABITACIONES_SM` (texto de SiteMinder → tipo de Ulysses), `SM_TARIFA` (desayuno / no reembolsable), `TOLERANCIA_PRECIO`. La lógica está en `js/reglas/cruce.js`; el lector del segundo informe en `js/informes/siteminder-habitaciones.js`.
- El desayuno solo se compara en Booking y Expedia: el nombre de la tarifa de Hotelbeds y GNA no lo dice.

### Hojas para imprimir

Sustituye los recortes en Paint. Con los CSV de Ulysses monta cuatro hojas A4 con el mismo aspecto (captura de la tabla estirada y título grande), sin avisos ni barras de scroll:

| Hoja | Sale de | Qué lleva |
|---|---|---|
| Service | Listado de Servicios | desayunos del día por habitación |
| Service By date | Listado de Servicios por Fecha | totales de desayunos por día |
| Salidas | Listado de Salidas | por habitación |
| Arrivals | Listado de Llegadas | por orden alfabético de huésped |

- Salidas y Arrivals se pueden poner en vertical u horizontal; la web recuerda lo elegido en ese ordenador.
- Se ajustan solas al número de filas; si la letra quedara demasiado pequeña, pasan a una segunda página (1/2, 2/2).
- **Imprimir** (una o todas) o **Guardar imagen** (PNG a 300 ppp).
- El título usa Britannic Bold si está instalada en el ordenador (viene con Office) y, si no, una letra propia dibujada a su imagen (`js/hojas/letra.js`, solo con las letras de los títulos).
- Qué columnas salen: `js/hojas/datos.js`. Cómo se dibuja: `js/hojas/pintar.js`.

### Pestaña Mossos

Es [MossSqCleaner](https://github.com/merinodpepe/MossSqCleaner) integrado en `mossos/`, dentro de un `<iframe>` con su propia CSP que solo permite conectarse a `photon.komoot.io` y `nominatim.openstreetmap.org` para buscar códigos postales (envía calle, localidad y país, nunca nombres). La búsqueda se puede desactivar en su configuración. Guarda en `localStorage` solo su configuración y los CP aprendidos. El botón **Pasar habitaciones y nombres del In House** le manda por `postMessage` la habitación y el nombre de cada huésped, para que al lado de cada línea del txt (p. ej. con teléfono «desti/.») salga su habitación.

### Por confirmar (ajustable en `js/config.js`)

- **Tasa turística**: el folio esperado se calcula como total + 9,24 € × (adultos + juniors) × noches (`TASA`). No cuadra en todas las reservas de ejemplo, así que el aviso es ámbar y con tolerancia (`TASA.maxDiferencia`, 50 €).
- **Hotelbeds**: cada precio sale dos veces, el normal y con el 18 % quitado, y se avisa de revisar el descuento (`HOTELBEDS.factor`).
- **Códigos de tarifa** (`BARNRSA`, `BARNRDES`, `BARSA`…): No ref y Des+ salen de `TARIFA`.
- **Depósitos**: solo se piden para Booking (`DEPOSITOS.canales`).
- **El Corte Inglés**: está como canal de crédito aunque no aparece en los ejemplos.

### Decisiones del turno de noche

- Forma de pago: cada señal (prepago, «Cobra a los clientes», No ref, Expedia Collect, tipo `AG`…) suma; si dos señales fuertes se contradicen se muestran las dos en ámbar en vez de elegir.
- SiteMinder ↔ Ulysses: se agrupan las habitaciones de una misma reserva y se suman sus precios; se empareja por nombre (sin orden ni acentos), fechas, canal y precio, y por la referencia OTA cuando está en el Listado de Salidas. Las canceladas solo se emparejan con lo que sobra.
- El día del turno sale de los informes (Llegadas → Salidas → In House); se puede cambiar a mano.
- Los fixtures de `tests/fixtures/turno/` están anonimizados con `tools/anonimizar.js`; los originales van en `datos/` (ignorado por git).

---

## Reservas del día (ReserveChecker original)

### Uso

1. Abre la web (GitHub Pages) o `index.html` directamente en el ordenador.
2. Arrastra uno o varios exports (`.tsv`, `.csv` o `.xlsx`) o pulsa **Cargar archivos**. Puedes añadir más archivos cuando quieras: se combinan en memoria y, si un localizador se repite, gana la fila del último archivo subido.
3. Empieza por **Acciones pendientes**: rojo = hay que hacer algo; ámbar = informativo. Pulsa un contador para ver solo esas reservas.
4. Marca cada reserva como **Revisada**. El contador "Revisadas X / Y" muestra lo que te queda del turno.
5. Pulsa el localizador para copiarlo y pegarlo en el buscador del PMS.

Atajo: `/` enfoca el buscador. Hay vista **Tabla** (densa) y **Tarjetas** (en móvil sale por defecto), modo oscuro automático o manual (botón ◐), exportación a CSV de lo que estás viendo e impresión.

Prueba sin datos reales con **Cargar datos de ejemplo** (4 reservas ficticias).

## Configuración original de columnas

En cada ficha de la Guía de listados (salvo Mossos, que no requiere configurar columnas), puedes subir una o varias capturas de la ventana de configuración, incluso si contienen parte de la pantalla de fondo. Al hacer scroll deja al menos dos nombres distintos en común con la captura anterior: se unen automáticamente las filas solapadas. Si no se puede confirmar el solapamiento, conserva las filas para que las revises antes de guardar. El OCR local busca Visible y Oculto y lee solo las filas visibles, en orden. Revisa y corrige el resultado antes de guardarlo como original. Una segunda captura permite compararlo sin sustituir el original automáticamente. Se guardan únicamente los nombres de columnas confirmados, por listado, en la sesión y en el archivo de progreso; no se guarda ni se envía la imagen. Si el panel no se reconoce, escribe las columnas manualmente.

## Cómo exportar del PMS

*Reservas → Lista*, filtra por **fecha de creación** (fecha de entrada al turno → fecha posterior al cierre, aunque todavía no sea medianoche) y exporta la tabla. Hacen falta todas las columnas del export "summary", con la cabecera en la fila 1:

`Localizador PMS · Llegada · Salida · Estancia · Noches · Titular · Booker · Alojamiento · Pensión · Alojamiento · Ocupación · Total · Total pagado · Balance · Fecha de creación · Período de tarifa · Tipo · Estado`

Antes de exportar, pasa a Visible **Segmento**, **Facturar a**, **Total pagado** y **Balance** (y quítalas después de subirlo). Con ellas la web marca con una chapa pequeña las reservas que no son de empresa y no tienen segmento «Individual Turístico» o «Facturar a» SELF. Sin ellas lee el summary igual, pero no lo comprueba.

Si falta alguna, la web dice cuál.

## Activar GitHub Pages

*Settings → Pages → Build and deployment → Source: Deploy from a branch →* rama `main` (o la rama de trabajo para probar), carpeta `/ (root)` → *Save*. En un par de minutos estará en `https://merinodpepe.github.io/ReserveChecker/`. Funciona también abriendo `index.html` directamente.

## Ajustar reglas, canales y pagos

Todo está en [`js/config.js`](js/config.js):

| Qué | Dónde |
|---|---|
| Capacidad por tipo de habitación | `CAPACIDADES` |
| Tipos que no necesitan nº de habitación (hoy solo `Doble`) | `TIPOS_SIN_ASIGNACION_OBLIGATORIA` |
| Añadir un canal: `'TEXTO DEL BOOKER': { id, etiqueta, clase }` | `CANALES` (el color va en `css/styles.css`, `.canal-<clase>`) |
| Etiquetas de pago (`DINERS` / `P.D`) por canal | `PAGO_POR_CANAL` |
| Umbrales de "precio por noche raro" | `PRECIO` |

Las reglas están en [`js/rules.js`](js/rules.js), cada una es una función pura. Para añadir una alerta, añade su tipo en `TIPOS` (id, nivel, prioridad, título) y su función en `REGLAS_INDIVIDUALES` o `REGLAS_DE_LOTE`. El panel y la lista la recogen solos.

### Alertas

Rojas (acción): Twin con 1 persona (cambiar a Doble, no el precio; tiene casilla "Hecho"), sin habitación asignada (todas menos `Doble`), varias habitaciones con menos números visibles, habitación repetida con fechas solapadas, fechas imposibles, pagado de más.

Ámbar (informativas): más personas que capacidad, varias habitaciones, mismo huésped con reservas encadenadas o solapadas, nueva reserva que sustituye a una cancelada del mismo titular, precio por noche raro, llegada pasada (¿no-show?). El desayuno incluido se muestra como etiqueta 🍳 y como filtro, no como alerta.

Solo se evalúan las reservas `Reservada`. `EnCasa` y `CheckedOut` salen en gris; las `Cancelada`, tachadas y ocultas por defecto.

## Pruebas

```sh
npm test        # = node --test tests/*.test.js  (Node 18+, sin dependencias)
```

## Decisiones tomadas

- **Scripts clásicos en vez de módulos ES.** Chrome bloquea los módulos ES al abrir un archivo con `file://`, y un requisito era que funcione abriendo `index.html` en local. Cada archivo de `js/` se registra en `window.RC` en el navegador y exporta con `module.exports` en Node para las pruebas. Sin compilación.
- **Fixtures anonimizados.** El repositorio es público, así que `tests/fixtures/` usa los exports de ejemplo con los nombres de titular sustituidos por otros inventados (mismos localizadores, tipos, importes y casos raros: espacios, mayúsculas, tildes José/JOSE…). No subas exports reales al repo; `.gitignore` ignora la carpeta `datos/` por si quieres guardarlos ahí.
- **Columnas localizadas por cabecera.** Las dos "Alojamiento" se distinguen por orden (1ª tipo, 2ª nº). Así aguanta columnas movidas.
- **Precio por noche** = `Total ÷ Noches` (noches-habitación). Las reservas con tarifa `Dia` o cuyo "Noches" no cuadra con noches reales × habitaciones no entran en la comparación de precios, para no dar falsos avisos. Umbral por defecto: menos de la mitad o más del doble de la mediana del tipo, con al menos 5 reservas de ese tipo.
- **Habitación repetida y mismo huésped** tienen en cuenta también las reservas `EnCasa` (ocupan habitación), pero la alerta solo aparece en las `Reservada`.
- **"Revisadas X / Y"** cuenta todas las reservas no canceladas cargadas.
- **"Hoy"** es la fecha del ordenador y se actualiza sola al pasar la medianoche.
- **Borrar datos** pide una segunda pulsación en lugar de un diálogo del navegador.
- **Exportar CSV** usa `;` y coma decimal para que Excel en español lo abra bien.
- Content-Security-Policy `default-src 'self'` sin estilos ni scripts en línea; `connect-src 'none'`, así el navegador impide cualquier petición de red desde la página.
- SheetJS 0.20.3 (`vendor/xlsx.full.min.js`, licencia Apache 2.0) para leer `.xlsx`.
