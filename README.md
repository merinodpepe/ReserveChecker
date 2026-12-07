# ReserveChecker

Web estática para revisar de un vistazo las reservas creadas en el turno de noche, a partir del export de la lista de reservas del PMS (Ulysses Suite).

**Privacidad:** todo se procesa en tu navegador. No hay servidor, analíticas, CDN, cookies ni `localStorage`. Al recargar o cerrar la pestaña, los datos desaparecen. El botón **Borrar datos** los quita de la memoria en el momento.

## Uso

1. Abre la web (GitHub Pages) o `index.html` directamente en el ordenador.
2. Arrastra uno o varios exports (`.tsv`, `.csv` o `.xlsx`) o pulsa **Cargar archivos**. Puedes añadir más archivos cuando quieras: se combinan en memoria y, si un localizador se repite, gana la fila del último archivo subido.
3. Empieza por **Acciones pendientes**: rojo = hay que hacer algo; ámbar = informativo. Pulsa un contador para ver solo esas reservas.
4. Marca cada reserva como **Revisada**. El contador "Revisadas X / Y" muestra lo que te queda del turno.
5. Pulsa el localizador para copiarlo y pegarlo en el buscador del PMS.

Atajo: `/` enfoca el buscador. Hay vista **Tabla** (densa) y **Tarjetas** (en móvil sale por defecto), modo oscuro automático o manual (botón ◐), exportación a CSV de lo que estás viendo e impresión.

Prueba sin datos reales con **Cargar datos de ejemplo** (4 reservas ficticias).

## Cómo exportar del PMS

*Reservas → Lista*, filtra por **fecha de creación** (ayer → hoy, el turno cruza la medianoche) y exporta la tabla. Hacen falta todas las columnas del export "summary", con la cabecera en la fila 1:

`Localizador PMS · Llegada · Salida · Estancia · Noches · Titular · Booker · Alojamiento · Pensión · Alojamiento · Ocupación · Total · Total pagado · Balance · Fecha de creación · Período de tarifa · Tipo · Estado`

Si falta alguna, la web dice cuál.

## Activar GitHub Pages

*Settings → Pages → Build and deployment → Deploy from a branch →* rama `main`, carpeta `/ (root)` → *Save*. En un par de minutos estará en `https://<usuario>.github.io/ReserveChecker/`.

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
