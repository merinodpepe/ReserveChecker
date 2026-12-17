/* MossSqCleaner · núcleo sin DOM (https://github.com/merinodpepe/MossSqCleaner). Integrado en Turno de noche, pestaña Mossos. */
'use strict';
/* =====================================================================
 *  NÚCLEO (sin DOM): reglas puras, codificación, búsqueda de CP
 * ===================================================================== */
const Core = (() => {

  const DEFAULT_CONFIG = {
    version: 1,
    delimiter: '|',
    encoding: 'auto',         // auto | utf-8 | windows-1252
    recordType: '2',          // '' = cualquier línea con suficientes campos
    minFields: 32,
    cols: { doc: 1, indicator: 3, phone: 22, support: 25, street: 26, province: 27, ine: 28, city: 29, country: 30, postal: 31 }, // base 0
    phoneTemplate: '',
    phonePrefix: '',
    phoneLength: 9,
    defaultCountry: 'ES',
    rules: { phone: true, indicator: true, support: true, postal: true },
    indicatorMode: 'np',      // np (N→P) | force | invalid
    onlineSearch: true,
    suffix: ''
  };

  /* ---------- Países ---------- */
  const COUNTRIES = {
    ES:{a3:'ESP',en:'Spain',n:['espana','spain'],re:/^(?:0[1-9]|[1-4]\d|5[0-2])\d{3}$/},
    PT:{a3:'PRT',en:'Portugal',n:['portugal'],re:/^\d{4}-\d{3}$/},
    FR:{a3:'FRA',en:'France',n:['francia','france'],re:/^\d{5}$/},
    AD:{a3:'AND',en:'Andorra',n:['andorra'],re:/^AD\d{3}$/},
    DE:{a3:'DEU',en:'Germany',n:['alemania','germany','deutschland'],re:/^\d{5}$/},
    IT:{a3:'ITA',en:'Italy',n:['italia','italy'],re:/^\d{5}$/},
    GB:{a3:'GBR',en:'United Kingdom',n:['reino unido','uk','united kingdom','inglaterra','england'],re:/^(GIR ?0AA|[A-PR-UWYZ]([0-9]{1,2}|([A-HK-Y][0-9]([0-9ABEHMNPRV-Y])?)|[0-9][A-HJKPS-UW]) ?[0-9][ABD-HJLNP-UW-Z]{2})$/},
    NL:{a3:'NLD',en:'Netherlands',n:['paises bajos','holanda','netherlands'],re:/^\d{4} ?[A-Z]{2}$/},
    BE:{a3:'BEL',en:'Belgium',n:['belgica','belgium'],re:/^\d{4}$/},
    CH:{a3:'CHE',en:'Switzerland',n:['suiza','switzerland'],re:/^\d{4}$/},
    AT:{a3:'AUT',en:'Austria',n:['austria'],re:/^\d{4}$/},
    US:{a3:'USA',en:'United States',n:['estados unidos','eeuu','united states'],re:/^\d{5}(-\d{4})?$/},
    IE:{a3:'IRL',en:'Ireland',n:['irlanda','ireland'],re:/^[A-Z]\d{2} ?[A-Z\d]{4}$/},
    LU:{a3:'LUX',en:'Luxembourg',n:['luxemburgo','luxembourg'],re:/^\d{4}$/},
    PL:{a3:'POL',en:'Poland',n:['polonia','poland'],re:/^\d{2}-\d{3}$/},
    SE:{a3:'SWE',en:'Sweden',n:['suecia','sweden'],re:/^\d{3} ?\d{2}$/},
    DK:{a3:'DNK',en:'Denmark',n:['dinamarca','denmark'],re:/^\d{4}$/},
    NO:{a3:'NOR',en:'Norway',n:['noruega','norway'],re:/^\d{4}$/},
    FI:{a3:'FIN',en:'Finland',n:['finlandia','finland'],re:/^\d{5}$/},
    MA:{a3:'MAR',en:'Morocco',n:['marruecos','morocco'],re:/^\d{5}$/},
    MX:{a3:'MEX',en:'Mexico',n:['mexico'],re:/^\d{5}$/},
    AR:{a3:'ARG',en:'Argentina',n:['argentina'],re:/^([A-Z]\d{4}[A-Z]{3}|\d{4})$/},
    BR:{a3:'BRA',en:'Brazil',n:['brasil','brazil'],re:/^\d{5}-?\d{3}$/},
    CZ:{a3:'CZE',en:'Czechia',n:['chequia','republica checa','czechia'],re:/^\d{3} ?\d{2}$/},
    GR:{a3:'GRC',en:'Greece',n:['grecia','greece'],re:/^\d{3} ?\d{2}$/},
    RO:{a3:'ROU',en:'Romania',n:['rumania','romania'],re:/^\d{6}$/},
    HU:{a3:'HUN',en:'Hungary',n:['hungria','hungary'],re:/^\d{4}$/},
    CA:{a3:'CAN',en:'Canada',n:['canada'],re:/^[ABCEGHJ-NPRSTVXY]\d[A-Z] ?\d[A-Z]\d$/}
  };
  const A3 = {}; const NAMES = {};
  for (const [a2, c] of Object.entries(COUNTRIES)) { A3[c.a3] = a2; c.n.forEach(n => { NAMES[n] = a2; }); }

  const PROV_ES = {'01':'Álava','02':'Albacete','03':'Alicante','04':'Almería','05':'Ávila','06':'Badajoz','07':'Baleares','08':'Barcelona','09':'Burgos','10':'Cáceres','11':'Cádiz','12':'Castellón','13':'Ciudad Real','14':'Córdoba','15':'A Coruña','16':'Cuenca','17':'Girona','18':'Granada','19':'Guadalajara','20':'Gipuzkoa','21':'Huelva','22':'Huesca','23':'Jaén','24':'León','25':'Lleida','26':'La Rioja','27':'Lugo','28':'Madrid','29':'Málaga','30':'Murcia','31':'Navarra','32':'Ourense','33':'Asturias','34':'Palencia','35':'Las Palmas','36':'Pontevedra','37':'Salamanca','38':'Santa Cruz de Tenerife','39':'Cantabria','40':'Segovia','41':'Sevilla','42':'Soria','43':'Tarragona','44':'Teruel','45':'Toledo','46':'Valencia','47':'Valladolid','48':'Bizkaia','49':'Zamora','50':'Zaragoza','51':'Ceuta','52':'Melilla'};

  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function normCountry(v, def) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return def ? normCountry(def, null) : null;
    const u = s.toUpperCase();
    if (COUNTRIES[u]) return u;
    if (A3[u]) return A3[u];
    return NAMES[norm(s)] || null;
  }

  function normPostal(cp, cc) {
    let s = String(cp == null ? '' : cp).trim().toUpperCase();
    if (cc === 'PT' && /^\d{7}$/.test(s)) s = s.slice(0, 4) + '-' + s.slice(4);
    return s;
  }

  function spanishProvince(fields, cols) {
    const p = String(fields[cols.province] == null ? '' : fields[cols.province]).trim();
    if (/^\d{1,2}$/.test(p)) { const c = p.padStart(2, '0'); if (PROV_ES[c]) return c; }
    const ine = String(fields[cols.ine] == null ? '' : fields[cols.ine]).trim();
    if (/^\d{5,6}$/.test(ine)) { const c = ine.slice(0, 2); if (PROV_ES[c]) return c; }
    return null;
  }

  /** Valida formato del país y, en España, que el prefijo coincida con la provincia. */
  function validatePostal(cpRaw, cc, fields, cols) {
    const cp = normPostal(cpRaw, cc);
    if (!cp) return { ok: false, reason: 'vacío' };
    const def = COUNTRIES[cc];
    if (!def) return { ok: true, reason: 'país sin regla' };
    if (!def.re.test(cp)) return { ok: false, reason: 'formato inválido para ' + cc };
    if (cc === 'ES' && fields) {
      const pv = spanishProvince(fields, cols);
      if (pv && cp.slice(0, 2) !== pv) return { ok: false, reason: 'CP ' + cp.slice(0, 2) + 'xxx no coincide con provincia ' + pv + ' (' + PROV_ES[pv] + ')' };
    }
    return { ok: true, reason: '' };
  }

  /* ---------- Regla: teléfono ---------- */
  function isValidPhone(v) {
    const s = String(v == null ? '' : v).replace(/[\s.\-()]/g, '');
    if (!/^\+?\d{9,15}$/.test(s)) return false;
    return !/^(\d)\1+$/.test(s.replace('+', ''));
  }
  function incrementDigits(str) {
    const a = String(str).split(''); let i = a.length - 1;
    while (i >= 0) {
      if (a[i] === '9') { a[i] = '0'; i--; } else { a[i] = String(+a[i] + 1); return a.join(''); }
    }
    return '1' + a.join('');
  }
  function generatePhone(prefix, length, rnd) {
    const p = String(prefix || '').replace(/\D/g, '');
    const len = Math.max(6, Math.min(15, parseInt(length, 10) || 9));
    if (!p) throw new Error('Indica con qué dígitos empieza');
    if (p.length >= len) throw new Error('El prefijo debe ser más corto que la longitud');
    let out = p;
    const r = rnd || (n => { const b = new Uint8Array(n); crypto.getRandomValues(b); return Array.from(b, x => x % 10); });
    r(len - p.length).forEach(d => { out += d; });
    return out;
  }
  /** ctx.phoneCur = siguiente número a asignar (se actualiza). Devuelve lista de cambios. */
  function fixPhone(fields, cfg, ctx) {
    const idx = cfg.cols.phone;
    if (isValidPhone(fields[idx])) return [];
    if (!ctx.phoneCur) return [{ idx, rule: 'phone', to: fields[idx], skipped: 'Sin teléfono plantilla' }];
    const to = ctx.phoneCur;
    ctx.phoneCur = incrementDigits(ctx.phoneCur);
    return [{ idx, rule: 'phone', from: fields[idx], to }];
  }

  /* ---------- Regla: indicador D / P ---------- */
  function detectDocType(doc) {
    const d = String(doc == null ? '' : doc).trim().toUpperCase().replace(/[\s.\-]/g, '');
    if (!d) return null;
    if (/^\d{8}[A-Z]$/.test(d) || /^[XYZ]\d{7}[A-Z]$/.test(d) || /^[A-HJNPQRSUVW]\d{7}[0-9A-J]$/.test(d)) return 'D';
    return 'P';
  }
  function fixIndicatorNP(fields, cfg) {
    const idx = cfg.cols.indicator;
    const cur = String(fields[idx] == null ? '' : fields[idx]).trim().toUpperCase();
    if (cfg.indicatorMode === 'np' || !cfg.indicatorMode) {
      return cur === 'N' ? [{ idx, rule: 'indicator', from: fields[idx], to: 'P' }] : [];
    }
    const want = detectDocType(fields[cfg.cols.doc]);
    if (!want) return [];
    if (cfg.indicatorMode === 'invalid' && (cur === 'D' || cur === 'P')) return [];
    if (cur === want && fields[idx] === want) return [];
    return [{ idx, rule: 'indicator', from: fields[idx], to: want }];
  }

  /* ---------- Regla: número de soporte (DNI/NIF y NIE) ---------- */
  // DNI/NIF: 3 letras + 6 dígitos. NIE: «E» + 8 dígitos (se completa a la izquierda con ceros).
  // Un DNI incompleto no se inventa: se avisa para revisarlo a mano.
  function fixSupport(fields, cfg) {
    const idx = cfg.cols.support;
    if (idx == null) return [];
    const doc = String(fields[cfg.cols.doc] == null ? '' : fields[cfg.cols.doc]).trim().toUpperCase().replace(/[\s.\-]/g, '');
    if (detectDocType(doc) !== 'D') return [];
    const raw = String(fields[idx] == null ? '' : fields[idx]).trim().toUpperCase().replace(/[\s.\-]/g, '');
    if (/^[XYZ]\d{7}[A-Z]$/.test(doc)) {
      if (!raw) return [{ idx, rule: 'support', skipped: 'NIE sin número de soporte' }];
      const m = raw.match(/^E?(\d{1,8})$/);
      if (!m) return [{ idx, rule: 'support', skipped: 'Número de soporte NIE no válido: ' + raw }];
      const to = 'E' + m[1].padStart(8, '0');
      return to === fields[idx] ? [] : [{ idx, rule: 'support', from: fields[idx], to }];
    }
    if (!raw) return [{ idx, rule: 'support', skipped: 'DNI/NIF sin número de soporte' }];
    if (/^[A-Z]{3}\d{6}$/.test(raw)) return [];
    return [{ idx, rule: 'support', skipped: 'Número de soporte DNI/NIF incompleto o no válido (' + raw + '): debe tener 3 letras y 6 dígitos' }];
  }

  /* ---------- Regla: código postal (evaluación pura) ---------- */
  function assessPostal(fields, cfg) {
    const raw = String(fields[cfg.cols.country] == null ? '' : fields[cfg.cols.country]).trim();
    let cc = normCountry(raw, cfg.defaultCountry), note = '';
    if (raw && !normCountry(raw, null)) { cc = normCountry(cfg.defaultCountry, null); note = 'País «' + raw + '» no reconocido: se usa ' + cc; }
    if (!cc) return { state: 'skip', reason: 'País no reconocido' };
    const v = validatePostal(fields[cfg.cols.postal], cc, fields, cfg.cols);
    if (v.ok) return { state: 'valid', cc, note };
    return { state: 'needs', cc, reason: v.reason, note };
  }
  function fixPostalCode(fields, cfg, cp) {
    const idx = cfg.cols.postal;
    if (!cp || fields[idx] === cp) return [];
    return [{ idx, rule: 'postal', from: fields[idx], to: cp }];
  }

  /* ---------- Calle: limpieza para consulta anónima ---------- */
  const TYPE_RE = /^(C|CL|CLL|CALLE|C\/|AV|AVD|AVDA|AVENIDA|AVINGUDA|PZA|PZ|PL|PLAZA|PLACA|PS|PSO|PASEO|PG|CTRA|CARRETERA|RDA|RONDA|TRAV|TRAVESIA|URB|CAMI|CAMINO|CARRER|RUA|R|AV\.)\.?$/i;
  const FLOOR_RE = /^((P|PI|PISO|PTA|PTAL|PUERTA|ESC|ESCALERA|BL|BLQ|BLOQUE|PL|PLANTA|AT|ATICO|ÁTICO|BJ|BAJO|BAJOS|ENT|ENTL|ENTLO|LOC|LOCAL|DCHA|DER|IZQ|IZDA|PRAL|PRINCIPAL)\.?\d*[ºª°]?|\d{1,2}[ºª°]|\d{1,2}-\d{1,2}|[PBE]\d{1,2})$/i;
  function cleanStreet(raw) {
    let t = String(raw == null ? '' : raw).replace(/[,;]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    while (t.length > 2 && FLOOR_RE.test(t[t.length - 1])) t.pop();
    if (t.length > 1 && TYPE_RE.test(t[0])) t.shift();
    let number = '';
    if (t.length > 1 && /^\d+[A-Za-z]?$/.test(t[t.length - 1])) number = t[t.length - 1];
    const name = (number ? t.slice(0, -1) : t).join(' ');
    return { name, number, query: (name + (number ? ' ' + number : '')).trim(), nameOnly: name };
  }

  /* ---------- Parseo / codificación ---------- */
  function parseText(text) {
    const parts = text.split(/(\r\n|\n|\r)/);
    const lines = [];
    for (let i = 0; i < parts.length; i += 2) lines.push({ text: parts[i], eol: parts[i + 1] || '' });
    return lines;
  }
  function detectEol(lines) {
    const c = { 'CRLF': 0, 'LF': 0, 'CR': 0 };
    lines.forEach(l => { if (l.eol === '\r\n') c.CRLF++; else if (l.eol === '\n') c.LF++; else if (l.eol === '\r') c.CR++; });
    const k = Object.keys(c).filter(x => c[x]).sort((a, b) => c[b] - c[a]);
    return k.length ? k.join(' + ') : 'sin salto';
  }
  function decodeBytes(buf, forced) {
    let bytes = new Uint8Array(buf); let bom = false;
    if (bytes[0] === 0xFF && bytes[1] === 0xFE || bytes[0] === 0xFE && bytes[1] === 0xFF) throw new Error('UTF-16 no soportado: guarda el archivo como UTF-8 o ANSI.');
    if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) { bom = true; bytes = bytes.subarray(3); }
    let enc = forced && forced !== 'auto' ? forced : null, text;
    if (enc === 'utf-8') text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    else if (enc) text = new TextDecoder('windows-1252').decode(bytes);
    else {
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); enc = 'utf-8'; }
      catch (e) { text = new TextDecoder('windows-1252').decode(bytes); enc = 'windows-1252'; }
    }
    return { text, enc, bom };
  }
  let REV1252 = null;
  function encodeText(text, enc, bom) {
    let out;
    if (enc === 'utf-8') out = new TextEncoder().encode(text);
    else {
      if (!REV1252) {
        REV1252 = new Map(); const d = new TextDecoder('windows-1252');
        for (let b = 0; b < 256; b++) REV1252.set(d.decode(Uint8Array.of(b)), b);
      }
      out = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) { const b = REV1252.get(text[i]); out[i] = b === undefined ? 63 : b; }
    }
    if (bom && enc === 'utf-8') { const r = new Uint8Array(out.length + 3); r.set([0xEF, 0xBB, 0xBF]); r.set(out, 3); return r; }
    return out;
  }

  /* ---------- Registros ---------- */
  function buildRecords(lines, cfg) {
    const recs = [];
    lines.forEach((ln, i) => {
      if (ln.text === '') return;
      const fields = ln.text.split(cfg.delimiter);
      if (fields.length < cfg.minFields) return;
      if (cfg.recordType !== '' && fields[0] !== cfg.recordType) return;
      recs.push({ li: i, n: i + 1, fields0: fields.slice(), fields, changes: [], notes: [], cp: { state: 'none' }, search: null });
    });
    return recs;
  }
  function processSync(recs, cfg) {
    const ctx = { phoneCur: /^\d+$/.test(cfg.phoneTemplate || '') ? cfg.phoneTemplate : '' };
    for (const rec of recs) {
      rec.changes = []; rec.notes = []; rec.fields = rec.fields0.slice(); rec.cp = { state: 'none' };
      const apply = chs => chs.forEach(ch => {
        if (ch.skipped) { rec.notes.push(ch.skipped); return; }
        rec.fields[ch.idx] = ch.to; rec.changes.push(ch);
      });
      if (cfg.rules.phone) apply(fixPhone(rec.fields, cfg, ctx));
      if (cfg.rules.indicator) apply(fixIndicatorNP(rec.fields, cfg));
      if (cfg.rules.support !== false) apply(fixSupport(rec.fields, cfg));
      if (cfg.rules.postal) {
        const a = assessPostal(rec.fields, cfg);
        rec.postal = a;
        if (a.note) rec.notes.push(a.note);
        if (a.state === 'valid') rec.cp = { state: 'valid' };
        else if (a.state === 'skip') rec.cp = { state: 'unresolved', reason: a.reason };
        else rec.cp = { state: 'pending', reason: a.reason };
      }
    }
  }
  const isChanged = rec => rec.fields.some((v, i) => v !== rec.fields0[i]);

  /* ---------- Red ---------- */
  function makeNet(fetchFn) {
    const last = {}; let errors = 0;
    const wait = async (key, gap) => {
      const now = Date.now(); const t = Math.max(0, (last[key] || 0) + gap - now); last[key] = now + t;
      if (t) await new Promise(r => setTimeout(r, t));
    };
    return {
      get errors() { return errors; },
      async getJson(url, key, gap) {
        await wait(key, gap);
        const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const to = ctl ? setTimeout(() => ctl.abort(), 12000) : null;
        try {
          const r = await fetchFn(url, ctl ? { signal: ctl.signal, headers: { Accept: 'application/json' } } : {});
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return await r.json();
        } catch (e) { errors++; return null; }
        finally { if (to) clearTimeout(to); }
      }
    };
  }
  const splitPostcodes = s => String(s || '').split(/[;,]/).map(x => x.trim()).filter(Boolean);
  const labelOf = p => [p.name, [p.street, p.housenumber].filter(Boolean).join(' '), p.city || p.town || p.village || p.municipality || p.locality, p.county || p.state].filter(Boolean).join(', ');

  async function photonCandidates(net, q, cc) {
    const j = await net.getJson('https://photon.komoot.io/api/?limit=10&q=' + encodeURIComponent(q), 'photon', 250);
    const out = [];
    for (const f of (j && j.features) || []) {
      const p = f.properties || {};
      if (cc && p.countrycode && String(p.countrycode).toUpperCase() !== cc) continue;
      for (const cp of splitPostcodes(p.postcode)) out.push({ cp, props: p, label: labelOf(p), src: 'Photon' });
    }
    return out;
  }
  async function nominatimCandidates(net, q, cc) {
    const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&countrycodes=' + cc.toLowerCase() + '&q=' + encodeURIComponent(q);
    const j = await net.getJson(url, 'nominatim', 1100);
    const out = [];
    for (const r of Array.isArray(j) ? j : []) {
      const a = r.address || {};
      const props = { name: r.name, street: a.road, housenumber: a.house_number, city: a.city || a.town || a.village || a.municipality, county: a.county, state: a.state, locality: a.suburb };
      for (const cp of splitPostcodes(a.postcode)) out.push({ cp, props, label: labelOf(props), src: 'Nominatim' });
    }
    return out;
  }
  function cityMatches(cityNorm, p) {
    if (!cityNorm) return true;
    return [p.city, p.town, p.village, p.municipality, p.locality, p.district, p.county, p.name, p.state].some(v => {
      const n = norm(v); return n && (n === cityNorm || (n.length >= 3 && cityNorm.length >= 3 && (n.includes(cityNorm) || cityNorm.includes(n))));
    });
  }
  function pickCandidate(cands, cc, validator, cityNorm, requireCity) {
    let v = cands.map(c => Object.assign({}, c, { cp: normPostal(c.cp, cc) })).filter(c => validator(c.cp));
    const hit = v.filter(c => cityMatches(cityNorm, c.props));
    if (hit.length) v = hit; else if (requireCity && cityNorm) v = [];
    if (!v.length) return null;
    const freq = new Map(); v.forEach(c => freq.set(c.cp, (freq.get(c.cp) || 0) + 1));
    let best = v[0].cp, bc = 0; for (const [cp, c] of freq) if (c > bc) { best = cp; bc = c; }
    return { cp: best, label: v.find(c => c.cp === best).label };
  }

  /** Cascada: caché calle → Photon/Nominatim con calle → caché localidad → Photon/Nominatim localidad. */
  async function resolvePostal(info, deps) {
    const { cc, street, city, provName, validator } = info;
    const { cache, net, online } = deps;
    const cityN = norm(city); const sc = cleanStreet(street);
    const kStreet = sc.query && cityN ? cc + '|' + cityN + '|' + norm(sc.query) : null;
    const kCity = cityN ? cc + '|' + cityN : null;
    const okCache = k => k && cache[k] && validator(normPostal(cache[k].cp, cc));
    const country = COUNTRIES[cc].en;
    const area = [city, provName && norm(provName) !== cityN ? provName : '', country].filter(Boolean).join(', ');

    if (okCache(kStreet)) return { cp: normPostal(cache[kStreet].cp, cc), via: 'cache', approx: false };
    if (online && sc.query && cityN) {
      const tries = [sc.query];
      if (sc.number) tries.push(sc.nameOnly);
      for (const t of tries) {
        const q = t + ', ' + area;
        let r = pickCandidate(await photonCandidates(net, q, cc), cc, validator, cityN, true);
        if (!r && t === tries[tries.length - 1]) r = pickCandidate(await nominatimCandidates(net, q, cc), cc, validator, cityN, true);
        if (r) { cache[kStreet] = { cp: r.cp, level: 'street', ts: Date.now() }; return { cp: r.cp, via: 'street', approx: t !== sc.query, label: r.label }; }
      }
    }
    if (okCache(kCity)) return { cp: normPostal(cache[kCity].cp, cc), via: 'cache', approx: true };
    if (online && cityN) {
      const q = area;
      let r = pickCandidate(await photonCandidates(net, q, cc), cc, validator, cityN, false);
      if (!r) r = pickCandidate(await nominatimCandidates(net, q, cc), cc, validator, cityN, false);
      if (r) { cache[kCity] = { cp: r.cp, level: 'zone', ts: Date.now() }; return { cp: r.cp, via: 'zone', approx: true, label: r.label }; }
    }
    return null;
  }

  function infoFor(rec, cfg) {
    const f = rec.fields, c = cfg.cols;
    const rawC = String(f[c.country] == null ? '' : f[c.country]).trim();
    const cc = normCountry(rawC, null) || normCountry(cfg.defaultCountry, null);
    const pv = cc === 'ES' ? spanishProvince(f, c) : null;
    return { cc, street: f[c.street] || '', city: f[c.city] || '', provName: pv ? PROV_ES[pv] : '',
      validator: cp => validatePostal(cp, cc, f, c).ok };
  }

  async function resolveAll(recs, cfg, deps) {
    const pend = recs.filter(r => r.cp.state === 'pending');
    const memo = new Map(); let done = 0;
    for (const rec of pend) {
      if (deps.cancelled && deps.cancelled()) return false;
      const info = infoFor(rec, cfg);
      const key = [info.cc, norm(info.city), norm(cleanStreet(info.street).query), info.provName].join('|');
      if (!info.city && !info.street) { rec.cp = { state: 'unresolved', reason: 'Sin calle ni localidad' }; }
      else {
        if (!memo.has(key)) memo.set(key, resolvePostal(info, deps));
        const res = await memo.get(key);
        if (res) {
          rec.changes.push(...fixPostalCode(rec.fields, cfg, res.cp).map(ch => { rec.fields[ch.idx] = ch.to; return ch; }));
          rec.cp = { state: res.via, approx: res.approx, label: res.label || '', value: res.cp, reason: rec.cp.reason };
        } else {
          rec.cp = { state: 'unresolved', reason: rec.cp.reason + (deps.online ? '' : ' · búsqueda online desactivada') };
        }
      }
      done++; if (deps.onProgress) deps.onProgress(done, pend.length);
    }
    return true;
  }

  /** Búsqueda manual de una fila: devuelve candidatos únicos con CP. */
  async function searchPostalFree(q, cc, validatorWarn, deps) {
    const out = [];
    const push = list => list.forEach(c => {
      const cp = normPostal(c.cp, cc);
      if (COUNTRIES[cc] && !COUNTRIES[cc].re.test(cp)) return;
      if (!out.some(o => o.cp === cp)) out.push({ cp, label: c.label, src: c.src, warn: validatorWarn(cp) });
    });
    const area = COUNTRIES[cc] ? ', ' + COUNTRIES[cc].en : '';
    push(await photonCandidates(deps.net, q + area, cc));
    if (out.length < 3) push(await nominatimCandidates(deps.net, q + area, cc));
    return out;
  }

  function cacheKeysFor(info) {
    const cityN = norm(info.city); const sc = cleanStreet(info.street);
    return { street: sc.query && cityN ? info.cc + '|' + cityN + '|' + norm(sc.query) : null, city: cityN ? info.cc + '|' + cityN : null };
  }

  return { DEFAULT_CONFIG, COUNTRIES, PROV_ES, norm, normCountry, normPostal, validatePostal, spanishProvince,
    isValidPhone, incrementDigits, generatePhone, fixPhone, detectDocType, fixIndicatorNP, fixSupport, assessPostal, fixPostalCode,
    cleanStreet, parseText, detectEol, decodeBytes, encodeText, buildRecords, processSync, isChanged,
    makeNet, resolvePostal, resolveAll, infoFor, searchPostalFree, cacheKeysFor, pickCandidate };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Core;
