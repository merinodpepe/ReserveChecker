/*
 * ReserveChecker · Utilidades de formato: fechas, importes, nombres y canales.
 * Las fechas se manejan siempre como texto ISO 'YYYY-MM-DD' (sin zona horaria);
 * nunca se usa new Date(string).
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const deps = isNode ? { config: require('./config.js') } : root.RC;
  const api = factory(deps);
  if (isNode) module.exports = api;
  else (root.RC = root.RC || {}).format = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (deps) {
  'use strict';
  const config = deps.config;
  const DIA_MS = 86400000;

  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

  const pad = (n) => String(n).padStart(2, '0');

  function fechaValida(y, m, d) {
    if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1)) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  /**
   * Convierte un valor de celda en { iso:'YYYY-MM-DD', hora:'hh:mm' }.
   * Acepta 'dd/mm/yyyy', 'dd/mm/yyyy hh:mm[:ss]', 'yyyy-mm-dd', número de serie de Excel o Date.
   * Devuelve null si está vacío o no se reconoce.
   */
  function parseFecha(valor) {
    if (valor === null || valor === undefined || valor === '') return null;
    let y, m, d, hh = 0, mi = 0;
    if (typeof valor === 'number' && isFinite(valor)) {
      // Serie de Excel (sistema 1900). Se interpreta en UTC para evitar desfases de zona.
      const dias = Math.floor(valor);
      const ms = Math.round((valor - dias) * DIA_MS);
      const dt = new Date(Date.UTC(1899, 11, 30) + dias * DIA_MS + ms);
      y = dt.getUTCFullYear(); m = dt.getUTCMonth() + 1; d = dt.getUTCDate();
      hh = dt.getUTCHours(); mi = dt.getUTCMinutes();
    } else if (valor instanceof Date) {
      if (isNaN(valor.getTime())) return null;
      y = valor.getFullYear(); m = valor.getMonth() + 1; d = valor.getDate();
      hh = valor.getHours(); mi = valor.getMinutes();
    } else {
      const s = String(valor).trim();
      let r = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/);
      if (r) {
        d = +r[1]; m = +r[2]; y = +r[3];
        if (r[4] !== undefined) { hh = +r[4]; mi = +r[5]; }
      } else {
        r = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T]+(\d{1,2}):(\d{2}))?/);
        if (!r) return null;
        y = +r[1]; m = +r[2]; d = +r[3];
        if (r[4] !== undefined) { hh = +r[4]; mi = +r[5]; }
      }
    }
    if (!fechaValida(y, m, d)) return null;
    return { iso: `${y}-${pad(m)}-${pad(d)}`, hora: `${pad(hh)}:${pad(mi)}` };
  }

  function isoAPartes(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return { y, m, d };
  }

  /** Número de día (desde 1970) de una fecha ISO. */
  function diaNum(iso) {
    const { y, m, d } = isoAPartes(iso);
    return Date.UTC(y, m - 1, d) / DIA_MS;
  }

  /** Días entre dos fechas ISO (b − a). */
  function diasEntre(a, b) {
    return diaNum(b) - diaNum(a);
  }

  /** Fecha ISO de hoy en la hora local del navegador. */
  function isoHoy(ahora) {
    const dt = ahora || new Date();
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  }

  function diaSemana(iso) {
    const { y, m, d } = isoAPartes(iso);
    return DIAS_CORTOS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  }

  /** 'dd/mm/yyyy' */
  function fechaCorta(iso) {
    if (!iso) return '';
    const { y, m, d } = isoAPartes(iso);
    return `${pad(d)}/${pad(m)}/${y}`;
  }

  /** 'Mar 8 dic' */
  function etiquetaDia(iso) {
    const { m, d } = isoAPartes(iso);
    return `${diaSemana(iso)} ${d} ${MESES_CORTOS[m - 1]}`;
  }

  /** 'Diciembre 2026' a partir de 'YYYY-MM' */
  function etiquetaMes(clave) {
    const [y, m] = clave.split('-').map(Number);
    return `${MESES[m - 1]} ${y}`;
  }

  /**
   * Importe del PMS → número. '2,073.12' → 2073.12. Si ya es número, se devuelve tal cual.
   * Tolera '1.234,50' (formato europeo) y el símbolo €.
   */
  function parseImporte(valor) {
    if (typeof valor === 'number') return isFinite(valor) ? valor : 0;
    if (valor === null || valor === undefined) return 0;
    let s = String(valor).replace(/[€\s ]/g, '');
    if (!s) return 0;
    const ultComa = s.lastIndexOf(',');
    const ultPunto = s.lastIndexOf('.');
    if (ultComa > ultPunto && /,\d{1,2}$/.test(s)) {
      s = s.replace(/\./g, '').replace(',', '.'); // europeo: 1.234,50
    } else {
      s = s.replace(/,/g, ''); // PMS: 2,073.12
    }
    const n = Number(s);
    return isFinite(n) ? n : 0;
  }

  /**
   * Hotelbeds: las dos cifras, { normal, rebajado } (rebajado = normal menos el 18 %). Si el total ya es
   * el de SiteMinder con el 18 % quitado, el normal es el de SiteMinder. null en los demás canales.
   */
  function hotelbeds(total, canalId, totalSM) {
    if (canalId !== 'hotelbeds' || typeof total !== 'number' || !Number.isFinite(total) || total <= 0) return null;
    const factor = deps.config.HOTELBEDS.factor;
    const c = (n) => Math.round(n * 100) / 100;
    if (typeof totalSM === 'number' && Math.abs(c(totalSM * factor) - total) <= deps.config.TOLERANCIA_PRECIO) return { normal: totalSM, rebajado: total };
    return { normal: total, rebajado: c(total * factor) };
  }

  /** El precio en texto; en Hotelbeds, los dos: '150,10 € (−18 %: 123,08 €)'. */
  function precioTexto(total, canalId, totalSM) {
    const hb = hotelbeds(total, canalId, totalSM);
    return hb ? `${moneda(hb.normal)} (−18 %: ${moneda(hb.rebajado)})` : moneda(total);
  }

  /** Número → '1.234,50 €' (es-ES, con separador de miles siempre). */
  function moneda(n) {
    if (n === null) return '¿?'; // dato que no se ha podido leer
    const v = Number(n) || 0;
    const neg = v < 0;
    const [ent, dec] = Math.abs(v).toFixed(2).split('.');
    const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${neg ? '−' : ''}${miles},${dec} €`;
  }

  /** Texto para comparar: sin tildes, minúsculas, espacios normalizados. */
  function clave(texto) {
    return String(texto || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/\s*,\s*/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function capitalizarPalabra(p) {
    if (!p) return p;
    // Siglas sin vocales (BV, SRL, SL) se dejan en mayúsculas.
    if (p === p.toUpperCase() && !/[aeiouáéíóúàèìòùäëïöüAEIOUÁÉÍÓÚÀÈÌÒÙÄËÏÖÜ]/.test(p) && /[A-ZÑÇ]/.test(p)) return p;
    return p.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_, sep, l) => sep + l.toUpperCase());
  }

  /** 'ALFERAIH , GHADAH ' → 'Alferaih, Ghadah' · 'García Rodríguez, Maria' → igual */
  function normalizarNombre(titular) {
    const limpio = String(titular || '').replace(/\s+/g, ' ').trim();
    if (!limpio) return '';
    return limpio
      .split(/\s*,\s*/)
      .map((parte) => parte.split(' ').map(capitalizarPalabra).join(' '))
      .join(', ');
  }

  /** Booker → { id, etiqueta, clase, nombre } */
  function normalizarCanal(booker) {
    const original = String(booker || '').replace(/\s+/g, ' ').trim();
    if (!original) return Object.assign({ nombre: '' }, config.CANAL_VACIO);
    const conocido = config.CANALES[original.toUpperCase()];
    if (conocido) return Object.assign({ nombre: original }, conocido);
    return Object.assign({}, config.CANAL_OTRO, { nombre: original, etiqueta: original });
  }

  /** '3 / 1' → { adultos: 3, ninos: 1 } */
  function parseOcupacion(valor) {
    const s = String(valor === null || valor === undefined ? '' : valor);
    const r = s.match(/(\d+)\s*\/\s*(\d+)/);
    if (r) return { adultos: +r[1], ninos: +r[2] };
    const solo = s.match(/(\d+)/);
    return { adultos: solo ? +solo[1] : 0, ninos: 0 };
  }

  function entero(valor) {
    if (typeof valor === 'number') return Math.round(valor);
    const n = parseInt(String(valor || '').replace(/[^\d-]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }

  function escapeHtml(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  return {
    parseFecha, diaNum, diasEntre, isoHoy, diaSemana, fechaCorta, etiquetaDia, etiquetaMes,
    parseImporte, moneda, hotelbeds, precioTexto, clave, normalizarNombre, normalizarCanal, parseOcupacion, entero, escapeHtml,
    MESES,
  };
});
