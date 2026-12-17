/* MossSqCleaner · interfaz. Única parte de la web con red: solo photon.komoot.io y nominatim.openstreetmap.org (CSP de mossos/index.html). */
'use strict';
/* =====================================================================
 *  INTERFAZ
 * ===================================================================== */
function initUI() {
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS_CFG = 'cierrecaja.config.v1', LS_CACHE = 'cierrecaja.cache.v1';
  const mem = {};
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return mem[k] || null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } }
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const merge = (base, over) => {
    const o = clone(base);
    if (over && typeof over === 'object') for (const k of Object.keys(over)) {
      if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) && over[k] && typeof over[k] === 'object') o[k] = merge(o[k], over[k]);
      else if (k in o) o[k] = over[k];
    }
    return o;
  };

  let cfg = (() => { try { return merge(Core.DEFAULT_CONFIG, JSON.parse(store.get(LS_CFG) || '{}')); } catch (e) { return clone(Core.DEFAULT_CONFIG); } })();
  let cache = (() => { try { return JSON.parse(store.get(LS_CACHE) || '{}') || {}; } catch (e) { return {}; } })();
  let file = null, parsed = null, recs = [], runId = 0, limit = 200, net = null;

  const saveCfg = () => store.set(LS_CFG, JSON.stringify(cfg));
  const saveCache = () => { store.set(LS_CACHE, JSON.stringify(cache)); updateCacheInfo(); };
  const updateCacheInfo = () => { $('#cacheInfo').textContent = Object.keys(cache).length + ' CP en caché'; };
  const status = (t, bad) => { const s = $('#status'); s.textContent = t || ''; s.classList.toggle('mal', !!bad); };

  /* ----- Configuración <-> DOM ----- */
  const COLNAMES = { doc: 'Documento', indicator: 'Indicador D/P', phone: 'Teléfono', support: 'Nº soporte', street: 'Calle', province: 'Cód. provincia', ine: 'Cód. municipio INE', city: 'Localidad', country: 'País', postal: 'Código postal' };
  $('#cols').innerHTML = Object.keys(COLNAMES).map(k => '<div><label for="col_' + k + '">' + COLNAMES[k] + '</label><input type="number" min="1" id="col_' + k + '" class="ancho"></div>').join('');
  $('#defaultCountry').innerHTML = Object.keys(Core.COUNTRIES).map(a => '<option value="' + a + '">' + a + ' · ' + Core.COUNTRIES[a].en + '</option>').join('');

  function writeCfg() {
    $('#phoneTemplate').value = cfg.phoneTemplate; $('#phonePrefix').value = cfg.phonePrefix; $('#phoneLength').value = cfg.phoneLength;
    $('#defaultCountry').value = cfg.defaultCountry; $('#rulePhone').checked = cfg.rules.phone; $('#ruleInd').checked = cfg.rules.indicator;
    $('#ruleCP').checked = cfg.rules.postal; $('#online').checked = cfg.onlineSearch; $('#indMode').value = cfg.indicatorMode;
    $('#suffix').value = cfg.suffix; $('#delimiter').value = cfg.delimiter; $('#encoding').value = cfg.encoding;
    $('#recordType').value = cfg.recordType; $('#minFields').value = cfg.minFields;
    Object.keys(COLNAMES).forEach(k => { $('#col_' + k).value = cfg.cols[k] + 1; });
  }
  function readCfg() {
    cfg.phoneTemplate = $('#phoneTemplate').value.replace(/\D/g, ''); cfg.phonePrefix = $('#phonePrefix').value.replace(/\D/g, '');
    cfg.phoneLength = parseInt($('#phoneLength').value, 10) || 9; cfg.defaultCountry = $('#defaultCountry').value;
    cfg.rules.phone = $('#rulePhone').checked; cfg.rules.indicator = $('#ruleInd').checked; cfg.rules.postal = $('#ruleCP').checked;
    cfg.onlineSearch = $('#online').checked; cfg.indicatorMode = $('#indMode').value; cfg.suffix = $('#suffix').value.trim();
    cfg.delimiter = $('#delimiter').value || '|'; cfg.encoding = $('#encoding').value; cfg.recordType = $('#recordType').value;
    cfg.minFields = parseInt($('#minFields').value, 10) || 1;
    Object.keys(COLNAMES).forEach(k => { const v = parseInt($('#col_' + k).value, 10); if (v >= 1) cfg.cols[k] = v - 1; });
    saveCfg();
  }
  document.querySelectorAll('#cfg input, #cfg select').forEach(el => { if (el.type !== 'file') el.addEventListener('change', readCfg); });
  $('#phoneTemplate').addEventListener('input', readCfg);

  $('#genPhone').addEventListener('click', () => {
    readCfg();
    try { cfg.phoneTemplate = Core.generatePhone(cfg.phonePrefix, cfg.phoneLength); $('#phoneTemplate').value = cfg.phoneTemplate; saveCfg(); status('Teléfono plantilla generado: ' + cfg.phoneTemplate + (file ? '. Pulsa Reprocesar para aplicarlo.' : '')); }
    catch (e) { status(e.message, true); }
  });

  /* ----- Exportar / importar ----- */
  const download = (name, bytes, type) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  $('#exp').addEventListener('click', () => {
    readCfg();
    download('cierre-caja-config.json', JSON.stringify({ app: 'mosssqcleaner', version: 1, exportedAt: new Date().toISOString(), config: cfg, cache }, null, 2), 'application/json');
  });
  $('#imp').addEventListener('click', () => $('#impFile').click());
  $('#impFile').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j || typeof j !== 'object' || (!j.config && !j.cache)) throw new Error('No parece un JSON de este programa');
      if (j.config) cfg = merge(Core.DEFAULT_CONFIG, j.config);
      if (j.cache && typeof j.cache === 'object') Object.keys(j.cache).forEach(k => { const v = j.cache[k]; if (v && typeof v.cp === 'string') cache[k] = { cp: v.cp, level: v.level === 'street' ? 'street' : 'zone', ts: +v.ts || 0 }; });
      writeCfg(); saveCfg(); saveCache(); status('Configuración importada (' + Object.keys(cache).length + ' CP en caché).');
      if (parsed) runProcess();
    } catch (err) { status('No se pudo importar: ' + err.message, true); }
  });
  $('#clearCache').addEventListener('click', () => { cache = {}; saveCache(); status('Caché borrada.'); });

  /* ----- Carga del archivo ----- */
  const readFile = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(f); });
  async function loadFile(f) {
    try {
      readCfg();
      const buf = await readFile(f);
      const d = Core.decodeBytes(buf, cfg.encoding);
      file = f; parsed = { enc: d.enc, bom: d.bom, lines: Core.parseText(d.text) };
      parsed.eol = Core.detectEol(parsed.lines);
      $('#fileInfo').textContent = f.name + ' · ' + (d.enc === 'utf-8' ? 'UTF-8' : 'Windows-1252') + (d.bom ? ' (BOM)' : '') + ' · ' + parsed.eol;
      await runProcess();
    } catch (err) { status('Error al leer el archivo: ' + err.message, true); }
  }
  $('#pick').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadFile(f); });
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) loadFile(f); });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => e.preventDefault());

  /* ----- Proceso ----- */
  async function runProcess() {
    if (!parsed) return;
    readCfg();
    const id = ++runId;
    $('#results').hidden = false; $('#download').disabled = true; limit = 200;
    recs = Core.buildRecords(parsed.lines, cfg);
    Core.processSync(recs, cfg);
    net = Core.makeNet((u, o) => fetch(u, o));
    const prog = $('#prog'); prog.hidden = false; prog.value = 0;
    const pending = recs.filter(r => r.cp.state === 'pending').length;
    status(pending && cfg.onlineSearch ? 'Buscando ' + pending + ' códigos postales…' : 'Procesando…');
    render();
    const ok = await Core.resolveAll(recs, cfg, {
      cache, net, online: cfg.onlineSearch, cancelled: () => id !== runId,
      onProgress: (d, t) => { prog.max = t; prog.value = d; status('Buscando códigos postales… ' + d + '/' + t); }
    });
    if (!ok || id !== runId) return;
    prog.hidden = true; saveCache(); render(); $('#download').disabled = false;
    const un = recs.filter(r => r.cp.state === 'unresolved').length;
    status('Listo.' + (net.errors ? ' Hubo ' + net.errors + ' errores de red en la búsqueda online.' : '') + (un ? ' ' + un + ' CP sin resolver: búscalos a mano en la tabla.' : ''));
  }
  $('#reprocess').addEventListener('click', runProcess);
  $('#showAll').addEventListener('change', () => { limit = 200; render(); });
  $('#more').addEventListener('click', () => { limit += 300; render(); });

  /* ----- Render ----- */
  const CP_TAG = { cache: ['Caché', 'ok'], street: ['Calle', 'ok'], zone: ['Localidad/Zona', 'warn'], manual: ['Manual', 'ok'], unresolved: ['Sin resolver', 'bad'], valid: ['CP válido', 'info'], pending: ['Pendiente…', 'info'] };
  const lineHtml = (rec, which) => {
    const f = which === 'old' ? rec.fields0 : rec.fields;
    return f.map((v, i) => {
      const t = esc(v);
      if (rec.fields[i] === rec.fields0[i]) return t;
      return '<span class="' + (which === 'old' ? 'o' : 'a') + '">' + (t === '' ? '∅' : t) + '</span>';
    }).join('<i>' + esc(cfg.delimiter) + '</i>');
  };
  const rowSearchDefault = rec => {
    const c = cfg.cols, sc = Core.cleanStreet(rec.fields[c.street]);
    return [sc.query, rec.fields[c.city]].filter(Boolean).join(', ');
  };
  function render() {
    const showAll = $('#showAll').checked;
    const total = parsed.lines.filter(l => l.text !== '').length;
    const mod = recs.filter(Core.isChanged).length;
    $('#sTotal').textContent = total; $('#sMod').textContent = mod;
    $('#sCP').textContent = recs.filter(r => ['cache', 'street', 'zone', 'manual'].includes(r.cp.state)).length;
    $('#sPhone').textContent = recs.reduce((n, r) => n + r.changes.filter(c => c.rule === 'phone').length, 0);
    $('#sInd').textContent = recs.reduce((n, r) => n + r.changes.filter(c => c.rule === 'indicator').length, 0);
    $('#sUnres').textContent = recs.filter(r => r.cp.state === 'unresolved').length;
    const rows = recs.filter(r => showAll || Core.isChanged(r) || ['unresolved', 'zone'].includes(r.cp.state));
    $('#emptyMsg').hidden = rows.length > 0;
    $('#tbody').innerHTML = rows.slice(0, limit).map(rec => {
      const i = recs.indexOf(rec); const tags = [];
      rec.changes.forEach(c => {
        if (c.rule === 'phone') tags.push('<span class="tag ok">Teléfono asignado</span>');
        if (c.rule === 'indicator') tags.push('<span class="tag ok">Indicador ' + esc(String(c.from).trim() || '∅') + ' → ' + esc(c.to) + '</span>');
      });
      rec.notes.forEach(n => tags.push('<span class="tag warn">' + esc(n) + '</span>'));
      const ct = CP_TAG[rec.cp.state];
      if (ct && rec.cp.state !== 'none') tags.push('<span class="tag ' + ct[1] + '">CP: ' + ct[0] + (rec.cp.approx && rec.cp.state !== 'zone' ? ' (aprox.)' : '') + '</span>');
      if (rec.cp.reason && rec.cp.state !== 'valid') tags.push('<div class="note">' + esc(rec.cp.reason) + '</div>');
      huespedesDe(rec).forEach(h => tags.push('<span class="tag inhouse" title="Del In House de la pestaña principal">🛏 ' + esc(h.habitacion) + ' · ' + esc(h.nombre) + '</span>'));
      if (rec.cp.warn) tags.push('<div class="note aviso">⚠ ' + esc(rec.cp.warn) + '</div>');
      return '<tr data-i="' + i + '"><td class="n">' + rec.n + '</td>' +
        '<td><div class="cmp"><div><div class="lbl">Antes</div><code class="ln">' + lineHtml(rec, 'old') + '</code></div>' +
        '<div><div class="lbl">Después</div><code class="ln">' + lineHtml(rec, 'new') + '</code></div></div></td>' +
        '<td>' + tags.join('') + '</td>' +
        '<td><form class="rs"><input type="search" aria-label="Buscar CP" placeholder="Buscar CP por ciudad o calle..." value="' + esc(rowSearchDefault(rec)) + '"><button type="submit">Buscar</button></form><ul class="res"></ul></td></tr>';
    }).join('');
    $('#more').hidden = rows.length <= limit;
    $('#more').textContent = 'Mostrar más (' + (rows.length - limit) + ' restantes)';
  }

  /* ----- Buscador por fila ----- */
  const tbody = $('#tbody');
  tbody.addEventListener('submit', async e => {
    e.preventDefault();
    const tr = e.target.closest('tr'); const rec = recs[+tr.dataset.i]; const ul = $('ul.res', tr);
    const q = $('input', tr).value.trim(); if (!q) return;
    const info = Core.infoFor(rec, cfg);
    if (!info.cc) { ul.innerHTML = '<li class="note">País no reconocido: no se puede buscar.</li>'; return; }
    ul.innerHTML = '<li class="note">Buscando…</li>';
    const warnOf = cp => { const v = Core.validatePostal(cp, info.cc, rec.fields, cfg.cols); return v.ok ? '' : v.reason; };
    const res = await Core.searchPostalFree(q, info.cc, warnOf, { net: net || Core.makeNet((u, o) => fetch(u, o)) });
    if (!res.length) { ul.innerHTML = '<li class="note">Sin resultados con código postal. Prueba con otra calle o localidad.</li>'; return; }
    ul.innerHTML = res.map((r, k) => '<li><button type="button" data-k="' + k + '"><b>' + esc(r.cp) + '</b> ' + esc(r.label) + (r.warn ? ' <span class="aviso">⚠ ' + esc(r.warn) + '</span>' : '') + '</button></li>').join('');
    ul._res = res;
  });
  tbody.addEventListener('click', e => {
    const b = e.target.closest('ul.res button'); if (!b) return;
    const tr = b.closest('tr'); const rec = recs[+tr.dataset.i]; const r = $('ul.res', tr)._res[+b.dataset.k];
    const info = Core.infoFor(rec, cfg); const keys = Core.cacheKeysFor(info);
    rec.fields[cfg.cols.postal] = r.cp;
    rec.cp = { state: 'manual', value: r.cp, label: r.label, warn: r.warn || '' };
    const k = keys.street || keys.city;
    if (k) cache[k] = { cp: r.cp, level: keys.street ? 'street' : 'zone', ts: Date.now() };
    saveCache(); render();
  });

  /* ----- Descarga ----- */
  $('#download').addEventListener('click', () => {
    const byLine = new Map(recs.map(r => [r.li, r]));
    const text = parsed.lines.map((ln, i) => { const r = byLine.get(i); return (r && Core.isChanged(r) ? r.fields.join(cfg.delimiter) : ln.text) + ln.eol; }).join('');
    const bytes = Core.encodeText(text, parsed.enc, parsed.bom);
    const m = file.name.match(/^(.*?)(\.[^.]*)?$/);
    download(m[1] + cfg.suffix + (m[2] || '.txt'), bytes, 'text/plain');
    status('Descargado ' + m[1] + cfg.suffix + (m[2] || '.txt'));
  });

  /* ----- In House de la pestaña principal (solo si el usuario pulsa el botón allí) ----- */
  let inhouse = [];
  const tokensDe = t => Core.norm(t).split(' ').filter(x => x.length >= 3);
  function huespedesDe(rec) {
    if (!inhouse.length) return [];
    const toks = new Set(tokensDe(rec.fields.join(' ')));
    return inhouse.filter(h => h.tokens.length && h.tokens.filter(t => toks.has(t)).length >= Math.min(2, h.tokens.length));
  }
  window.addEventListener('message', e => {
    if (e.source !== window.parent || window.parent === window) return;
    const d = e.data;
    if (!d || d.tipo !== 'turno-inhouse' || !Array.isArray(d.huespedes)) return;
    inhouse = d.huespedes.slice(0, 500).map(h => ({
      habitacion: String(h.habitacion || '').slice(0, 10),
      nombre: String(h.nombre || '').slice(0, 80),
      tokens: (Array.isArray(h.tokens) ? h.tokens : tokensDe(h.nombre)).map(t => Core.norm(t)).filter(t => t.length >= 3).slice(0, 8)
    }));
    $('#inhouseInfo').textContent = inhouse.length + ' huéspedes del In House cargados: se muestra su habitación al lado de cada línea.';
    $('#inhouseInfo').hidden = false;
    if (parsed) render();
  });

  writeCfg(); updateCacheInfo();
}
if (typeof document !== 'undefined') initUI();
