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

  async function leerCaptura(id, archivo) {
    const f = fichas.get(id);
    if (!archivo || ocupado) return;
    if (!archivo.type.startsWith('image/') || archivo.size > 25 * 1024 * 1024) {
      f.estado.textContent = 'Elige una imagen PNG, JPG o WebP de hasta 25 MB.';
      return;
    }
    let worker, imagen;
    ocupado = true;
    for (const ficha of fichas.values()) { ficha.input.disabled = true; ficha.guardar.disabled = true; }
    f.estado.textContent = 'Preparando el reconocimiento local…';
    f.editor.value = '';
    compararFicha(id);
    try {
      if (!window.Tesseract) throw new Error('OCR no disponible');
      imagen = await createImageBitmap(archivo);
      const escala = Math.min(1, 3200 / Math.max(imagen.width, imagen.height));
      const canvas = dibujar(imagen, 0, 0, imagen.width, imagen.height, escala);
      worker = await window.Tesseract.createWorker('spa', 1, {
        workerPath: base + 'worker.min.js', corePath: base + 'tesseract-core-lstm.wasm.js',
        langPath: base, workerBlobURL: false, cacheMethod: 'none',
        logger: m => { if (m.status === 'recognizing text') f.estado.textContent = 'Leyendo captura… ' + Math.round(m.progress * 100) + '%'; },
      });
      // Primera lectura: solo para localizar las dos cabeceras y los límites.
      await worker.setParameters({ tessedit_pageseg_mode: '11' });
      const primera = await worker.recognize(canvas, {}, { blocks: true, text: false });
      const zona = C.localizar(primera.data, canvas.width, canvas.height);
      if (!zona) {
        f.estado.textContent = 'No he podido delimitar el panel «Visible». Prueba una captura que incluya las cabeceras Visible y Oculto y los botones inferiores, o escribe las columnas manualmente.';
        return;
      }
      // Segunda lectura: únicamente el panel Visible, sin los tiradores ni el fondo.
      f.estado.textContent = 'Leyendo únicamente las columnas visibles…';
      const recorte = dibujar(canvas, zona.x, zona.y, zona.ancho, zona.alto, Math.min(2, 3000 / Math.max(zona.ancho, zona.alto)));
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      const segunda = await worker.recognize(recorte, {}, { blocks: true, text: false });
      const columnas = C.extraer(segunda.data);
      f.editor.value = columnas.join('\n');
      f.estado.textContent = columnas.length
        ? 'He leído ' + columnas.length + ' columnas. Revisa el texto y su orden antes de guardarlo. ' +
          'Solo se incluyen las filas que se ven en la captura; comprueba que no haya más al hacer scroll.'
        : 'No se han podido leer las columnas. Puedes escribirlas manualmente.';
    } catch (e) {
      f.estado.textContent = 'No se ha podido leer la captura en este navegador. Prueba otra imagen o escribe las columnas manualmente.';
    } finally {
      if (worker) await worker.terminate().catch(() => {});
      if (imagen) imagen.close();
      ocupado = false;
      for (const [clave, ficha] of fichas) { ficha.input.disabled = false; compararFicha(clave); }
    }
  }

  function enlazar() {
    for (const id of C.IDS) {
      const ficha = document.getElementById('listado-' + id);
      if (!ficha) continue;
      const panel = document.createElement('section');
      panel.className = 'captura-columnas';
      panel.innerHTML = `<h3>Configuración original de columnas</h3>
        <p>Antes de cambiar las columnas, sube una captura de «Configuración de columna». Se busca el panel Visible, aunque aparezca el resto de la pantalla. La imagen se lee en este navegador y no se guarda.</p>
        <label class="captura-selector">Subir captura de este listado <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp"></label>
        <p class="sub captura-estado" role="status" aria-live="polite"></p>
        <div class="captura-original"></div>
        <label class="captura-edicion">Columnas de la nueva captura (una por línea, en orden)<textarea rows="5" placeholder="Localizador PMS&#10;Llegada&#10;Salida"></textarea></label>
        <p class="captura-comparacion" aria-live="polite"></p>
        <div class="captura-acciones">
          <button type="button" class="btn btn-secundario btn-pequeno captura-guardar" disabled>Guardar como original</button>
          <button type="button" class="btn btn-secundario btn-pequeno captura-borrar" hidden>Borrar original</button>
        </div>
        <p class="sub">El original no cambia al subir otra captura. Se conserva en esta sesión y en el archivo de progreso.</p>`;
      ficha.appendChild(panel);
      const q = s => panel.querySelector(s);
      const f = { input: q('input'), editor: q('textarea'), estado: q('.captura-estado'), original: q('.captura-original'), comparacion: q('.captura-comparacion'), guardar: q('.captura-guardar'), borrar: q('.captura-borrar') };
      fichas.set(id, f);
      f.input.addEventListener('change', () => { const archivo = f.input.files[0]; f.input.value = ''; leerCaptura(id, archivo); });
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
