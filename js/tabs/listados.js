/* Guía de listados: un original independiente por informe, sin guardar imágenes. */
(function () {
  'use strict';
  const RC = window.RC, C = RC.columnasCaptura, esc = RC.ui.esc;
  let originales = {};
  const fichas = new Map();
  let ocupado = false;
  const base = new URL('vendor/ocr/', document.baseURI).href;
  const foto = () => C.validar(originales);
  function restaurar(datos) { originales = C.validar(datos); render(); }

  function renderFicha(id) {
    const f = fichas.get(id);
    if (!f) return;
    const original = originales[id] || [];
    f.original.innerHTML = original.length
      ? '<p><b>Configuración original guardada (' + original.length + ' columnas)</b></p><ol class="cols">' + original.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>'
      : '<p class="sub">Aún no has guardado la configuración original de este listado.</p>';
    f.borrar.hidden = !original.length;
    f.guardar.textContent = original.length ? 'Sustituir original por esta lista' : 'Guardar como original';
    compararFicha(id);
  }
  function compararFicha(id) {
    const f = fichas.get(id);
    const original = originales[id] || [], actual = C.lista(f.editor.value);
    f.guardar.disabled = ocupado || !actual.length;
    f.comparacion.textContent = '';
    if (!original.length || !actual.length) return;
    if (original.includes('?') || actual.includes('?')) { f.comparacion.textContent = 'Hay columnas sin identificar (?). Revísalas antes de comparar.'; return; }
    const d = C.comparar(original, actual);
    const partes = [];
    if (d.anadidas.length) partes.push('Añadidas: ' + d.anadidas.join(', '));
    if (d.retiradas.length) partes.push('Retiradas: ' + d.retiradas.join(', '));
    if (d.ordenDistinto) partes.push('Ha cambiado el orden relativo.');
    f.comparacion.textContent = partes.length ? partes.join(' · ') : 'Coincide con la configuración original.';
  }
  function render() { for (const id of fichas.keys()) renderFicha(id); }

  function dibujar(imagen, x, y, ancho, alto, escala) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(ancho * escala));
    c.height = Math.max(1, Math.round(alto * escala));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(imagen, x, y, ancho, alto, 0, 0, c.width, c.height);
    return c;
  }

  async function leerUna(worker, archivo) {
    if (!archivo.type.startsWith('image/') || archivo.size > 25 * 1024 * 1024) return { error: 'Elige una imagen PNG, JPG o WebP de hasta 25 MB.' };
    let imagen;
    try {
      imagen = await createImageBitmap(archivo);
      const escala = Math.min(1, 3200 / Math.max(imagen.width, imagen.height));
      const canvas = dibujar(imagen, 0, 0, imagen.width, imagen.height, escala);
      // Primera lectura: solo para localizar las dos cabeceras y los límites.
      await worker.setParameters({ tessedit_pageseg_mode: '11' });
      const primera = await worker.recognize(canvas, {}, { blocks: true, text: false });
      const zona = C.localizar(primera.data, canvas.width, canvas.height);
      if (!zona) return { error: 'No he podido delimitar el panel Visible; incluye las cabeceras y los botones inferiores.' };
      // Segunda lectura: únicamente el panel Visible, sin los tiradores ni el fondo.
      const recorte = dibujar(canvas, zona.x, zona.y, zona.ancho, zona.alto, Math.min(2, 3000 / Math.max(zona.ancho, zona.alto)));
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      const segunda = await worker.recognize(recorte, {}, { blocks: true, text: false });
      const columnas = C.extraer(segunda.data);
      return columnas.length ? { columnas } : { error: 'No se han podido leer las columnas.' };
    } catch (e) {
      return { error: 'No se ha podido leer la imagen en este navegador.' };
    } finally { if (imagen) imagen.close(); }
  }

  async function leerCapturas(id, archivos) {
    const f = fichas.get(id);
    if (!archivos.length || ocupado) return;
    let worker, numero = 0, leidas = 0, solapadas = 0, invertida = false, revisar = false;
    const errores = [];
    let columnas = C.lista(f.editor.value);
    ocupado = true;
    for (const ficha of fichas.values()) { ficha.input.disabled = true; ficha.guardar.disabled = true; ficha.nueva.disabled = true; }
    f.editor.disabled = true;
    f.estado.textContent = 'Preparando el reconocimiento local…';
    try {
      if (!window.Tesseract) throw new Error('OCR no disponible');
      worker = await window.Tesseract.createWorker('spa', 1, {
        workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-lstm.wasm.js',
        langPath: base, workerBlobURL: false, cacheMethod: 'none',
        logger: m => { if (m.status === 'recognizing text') f.estado.textContent = 'Leyendo captura ' + numero + ' de ' + archivos.length + '… ' + Math.round(m.progress * 100) + '%'; },
      });
      for (const archivo of archivos) {
        numero++;
        f.estado.textContent = 'Leyendo captura ' + numero + ' de ' + archivos.length + '…';
        const lectura = await leerUna(worker, archivo);
        if (!lectura.columnas) { errores.push('Captura ' + numero + ': ' + lectura.error); continue; }
        leidas++;
        const union = C.unirCapturas(columnas, lectura.columnas);
        columnas = union.columnas;
        solapadas += union.solapadas;
        invertida ||= union.invertida;
        revisar ||= union.revisar;
        f.editor.value = columnas.join('\n');
      }
      const resumen = ['Capturas leídas: ' + leidas + '/' + archivos.length + '. Lista provisional: ' + columnas.length + ' columnas.'];
      if (solapadas) resumen.push('Filas solapadas unidas: ' + solapadas + '.');
      if (invertida) resumen.push('He ajustado el orden de las capturas según las filas coincidentes.');
      if (revisar) resumen.push('No he podido confirmar algún solapamiento: he conservado todas esas filas en el orden de selección.');
      resumen.push(...errores, 'Revisa el orden y comprueba que no falten filas entre capturas antes de guardar.');
      f.estado.textContent = resumen.join(' ');
    } catch (e) {
      f.estado.textContent = 'No se ha podido iniciar el reconocimiento. Se conserva la lista que ya tenías. Puedes probar de nuevo o escribir las columnas manualmente.';
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      ocupado = false;
      f.editor.disabled = false;
      for (const [clave, ficha] of fichas) { ficha.input.disabled = false; ficha.nueva.disabled = false; compararFicha(clave); }
    }
  }

  function enlazar() {
    for (const id of C.IDS) {
      const ficha = document.getElementById('listado-' + id);
      if (!ficha) continue;
      const panel = document.createElement('section');
      panel.className = 'captura-columnas';
      panel.innerHTML = `<h3>Configuración original de columnas</h3>
        <p>Antes de cambiar las columnas, sube una o varias capturas de «Configuración de columna». Si haces scroll, deja al menos dos columnas de la anterior en la siguiente. Se busca el panel Visible y se unen las filas coincidentes. Las imágenes se leen en este navegador y no se guardan.</p>
        <label class="captura-selector">Añadir capturas de este listado <input type="file" multiple accept="image/png,image/jpeg,image/webp,image/bmp"></label>
        <p class="sub captura-estado" role="status" aria-live="polite"></p>
        <div class="captura-original"></div>
        <label class="captura-edicion">Columnas de las capturas (una por línea, en orden)<textarea rows="5" placeholder="Localizador PMS&#10;Llegada&#10;Salida"></textarea></label>
        <p class="captura-comparacion" aria-live="polite"></p>
        <div class="captura-acciones">
          <button type="button" class="btn btn-secundario btn-pequeno captura-guardar" disabled>Guardar como original</button>
          <button type="button" class="btn btn-secundario btn-pequeno captura-nueva">Empezar nueva lectura</button>
          <button type="button" class="btn btn-secundario btn-pequeno captura-borrar" hidden>Borrar original</button>
        </div>
        <p class="sub">El original no cambia al subir otra captura. Se conserva en esta sesión y en el archivo de progreso.</p>`;
      ficha.appendChild(panel);
      const q = s => panel.querySelector(s);
      const f = { input: q('input'), editor: q('textarea'), estado: q('.captura-estado'), original: q('.captura-original'), comparacion: q('.captura-comparacion'), guardar: q('.captura-guardar'), nueva: q('.captura-nueva'), borrar: q('.captura-borrar') };
      fichas.set(id, f);
      f.input.addEventListener('change', () => { const archivos = Array.from(f.input.files); f.input.value = ''; leerCapturas(id, archivos); });
      f.nueva.addEventListener('click', () => {
        if (ocupado) return;
        f.editor.value = '';
        f.estado.textContent = 'Nueva lectura iniciada. El original guardado no cambia.';
        compararFicha(id);
      });
      f.editor.addEventListener('input', () => compararFicha(id));
      f.guardar.addEventListener('click', () => {
        const columnas = C.lista(f.editor.value);
        if (!columnas.length || ocupado) return;
        originales[id] = columnas;
        f.editor.value = '';
        f.estado.textContent = 'Original guardado para este listado.';
        renderFicha(id);
      });
      f.borrar.addEventListener('click', () => {
        delete originales[id];
        f.estado.textContent = 'Original borrado de este listado.';
        renderFicha(id);
      });
      renderFicha(id);
    }
  }

  RC.tabs = RC.tabs || {};
  RC.tabs.listados = { enlazar, render, foto, restaurar };
})();
