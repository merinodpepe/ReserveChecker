/*
 * ReserveChecker · Configuración editable.
 * Cambia aquí capacidades, canales, reglas de pago y umbrales sin tocar el resto del código.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).config = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Personas máximas por habitación de cada tipo (texto exacto del PMS). */
  const CAPACIDADES = {
    'Doble': 2,
    'Doble con Balcón': 2,
    'Twin': 2,
    'King': 2,
    'Triple': 4,
    'Junior Suite': 4,
    'Suite': 4,
  };

  /** Tipos que NO necesitan habitación asignada (comparación exacta del texto completo). */
  const TIPOS_SIN_ASIGNACION_OBLIGATORIA = ['Doble'];

  /**
   * Canales conocidos. La clave es el texto del Booker en MAYÚSCULAS.
   * id: identificador interno · etiqueta: texto de la chapa · clase: color en CSS (.canal-<clase>).
   */
  const CANALES = {
    'SELF (DIRECTOS)': { id: 'directo', etiqueta: 'Directo', clase: 'directo' },
    'BOOKING.COM': { id: 'booking', etiqueta: 'Booking', clase: 'booking' },
    'EXPEDIA TRAVEL': { id: 'expedia', etiqueta: 'Expedia', clase: 'expedia' },
    'HOTELBEDS PRODUCT SLU': { id: 'hotelbeds', etiqueta: 'Hotelbeds', clase: 'hotelbeds' },
    'EL CORTE INGLES': { id: 'corteingles', etiqueta: 'Corte Inglés', clase: 'corteingles' },
    'VIAJES EL CORTE INGLES': { id: 'corteingles', etiqueta: 'Corte Inglés', clase: 'corteingles' },
    'VIAJES EL CORTE INGLES S.A.': { id: 'corteingles', etiqueta: 'Corte Inglés', clase: 'corteingles' },
  };
  /** Booker vacío. */
  const CANAL_VACIO = { id: 'sin', etiqueta: 'Sin canal', clase: 'sin' };
  /** Cualquier otro Booker (empresas, agencias). Se muestra su nombre. */
  const CANAL_OTRO = { id: 'empresa', etiqueta: 'Empresa/Agencia', clase: 'empresa' };

  /**
   * Reglas de pago por canal (id de canal → función que devuelve la etiqueta o null).
   * Solo Directo lleva etiqueta: DINERS si no queda nada pendiente, P.D si queda balance.
   * Para el resto no se deduce nada (con Booking el export no dice si está pagado).
   */
  const PAGO_POR_CANAL = {
    directo: (r) =>
      r.balance === null ? null // sin columna Balance no se puede saber si está pagado
      : r.balance > 0.004
        ? { texto: 'P.D', nivel: 'ambar', titulo: 'Pago pendiente (directo)' }
        : { texto: 'DINERS', nivel: 'verde', titulo: 'Pagado (directo)' },
  };

  /** Precio por noche raro: se compara (Total ÷ Noches) con la mediana del mismo tipo en el lote. */
  const PRECIO = {
    minimoReservasPorTipo: 5, // con menos reservas de un tipo no se evalúa
    factorBajo: 0.5, // por debajo de la mitad de la mediana → alerta
    factorAlto: 2.0, // por encima del doble de la mediana → alerta
  };

  /** Estados conocidos del PMS. */
  const ESTADOS = {
    activa: 'Reservada',
    cancelada: 'Cancelada',
    informativos: ['EnCasa', 'CheckedOut'],
  };

  /**
   * Comprobación de las reservas que no son de empresa (Booker = Directo u OTA conocida).
   * facturarA: el texto de «Facturar a» tiene que empezar así.
   */
  const REVISION = { segmento: 'Individual Turístico', facturarA: 'SELF' };
  /** Columnas que hay que mostrar en Ulysses antes de exportar el summary y quitar después. */
  const COLUMNAS_EXTRA = [
    { campo: 'segmento', nombre: 'Segmento' },
    { campo: 'facturarA', nombre: 'Facturar a' },
    { campo: 'pagado', nombre: 'Total pagado' },
    { campo: 'balance', nombre: 'Balance' },
    { campo: 'codigoTarifa', nombre: 'Tarifa' },
  ];

  /** Pensión con desayuno incluido. */
  const PENSION_DESAYUNO = 'Alojamiento y Desayuno';

  // =====================================================================
  //  TURNO DE NOCHE (informes de Ulysses + SiteMinder)
  // =====================================================================

  /** Códigos de producto de los listados de Ulysses → nombre largo (el del summary). */
  const PRODUCTOS = {
    DOB: 'Doble',
    DOBB: 'Doble con Balcón',
    TWI: 'Twin',
    KIN: 'King',
    SUI: 'Suite',
    JSU: 'Junior Suite',
    TRI: 'Triple',
  };
  /** Productos que no necesitan habitación asignada en arrivals (el resto son «especiales»). */
  const PRODUCTOS_SIN_ASIGNACION = ['DOB'];

  /** Pensión de los listados. */
  const PENSIONES = { SA: 'Solo alojamiento', DES: 'Desayuno' };

  /**
   * Código de tarifa del Listado de Llegadas (BARSA, BARNRSA, BARNRDES…). POR CONFIRMAR.
   * noRef: contiene NR · desayuno: termina en DES · soloAloj: termina en SA.
   */
  const TARIFA = {
    noRef: /NR/,
    desayuno: /DES$/,
    soloAlojamiento: /SA$/,
  };

  /**
   * Canales que se cierran a crédito tras el cierre (columna Crédito de Salidas).
   * Cada uno con su color (.credito-<clase> en css). Expedia solo si tipo de pago AG.
   */
  const CREDITO = {
    hotelbeds: { etiqueta: 'Hotelbeds', clase: 'hotelbeds' },
    expedia: { etiqueta: 'Expedia', clase: 'expedia' },
    corteingles: { etiqueta: 'Corte Inglés', clase: 'corteingles' },
  };

  /** Hotelbeds: comparar el precio de SiteMinder con este factor (18 % de descuento). POR CONFIRMAR. */
  const HOTELBEDS = { factor: 0.82, aviso: 'revisar 18 % de descuento' };
  const CORTE_INGLES = { aviso: 'mirar si las tasas van incluidas' };

  /**
   * Tasa turística para comprobar el total del folio en Salidas. POR CONFIRMAR.
   * esperado = total reserva + porPersonaNoche × (adultos + juniors) × noches (AG Expedia: solo la tasa).
   * Aviso si |folio − esperado| > mín(porPersonaNoche × todas las personas × noches, maxDiferencia).
   */
  const TASA = {
    porPersonaNoche: 9.24,
    maxDiferencia: 50,
    cuentanNinos: false,
  };

  /**
   * Enlace directo a una reserva en Ulysses. WIL/00121066/125263 → número 00121066, línea (roomStay) 125263.
   * La parte «{"roomStay":N}» va codificada como en el navegador. Sin línea, se abre la reserva sin habitación.
   */
  /** Habitaciones con un huésped fijo (estancia permanente): no se revisa su forma de pago. */
  const HABITACIONES_FIJAS = ['406'];

  const ULYSSES = { base: 'https://wilsonbcn.ulysescloud.com/pms/property/10/reservation/' };
  function enlaceUlysses(loc, seccion) {
    const m = String(loc || '').trim().match(/^[A-Za-z]{2,4}\/(\d{5,})(?:\/(\d+))?$/);
    if (!m) return null;
    return `${ULYSSES.base}${m[1]}${m[2] ? `?ReservationState_1=%7B%22roomStay%22:${m[2]}%7D` : ''}${seccion === 'billing' ? '&GridStateFolioFolioSummaryPage_1=%7B%22sort%22:%7B%22sort%22:%22code%22,%22sortMode%22:%22asc%22%7D%7D' : ''}#${seccion || 'overview'}`;
  }

  /**
   * Enlace a «Factura Créditos» (folio/billing de la habitación). El id de reserva va sin ceros:
   * WIL/00119685/123790 → /folio/billing/119685123790 con reservationId 119685 y roomStay 123790.
   * Los folios concretos (firstElement/secondElement) no salen del localizador: Ulysses abre el facturador de la habitación.
   */
  function enlaceFacturaCreditos(loc) {
    const c = codigosUlysses(loc);
    if (!c || !c.linea) return null;
    const reserva = String(Number(c.wil));
    const estado = `%7B%22reservationId%22:${reserva},%22reservationRoomStayId%22:${c.linea}%7D`;
    return `https://wilsonbcn.ulysescloud.com/pms/property/10/folio/billing/${reserva}${c.linea}?Billing_1=${estado}`;
  }

  /** Partes del localizador: WIL/00121066/125263 → { wil: '00121066', linea: '125263' }. */
  function codigosUlysses(loc) {
    const m = String(loc || '').trim().match(/^[A-Za-z]{2,4}\/(\d{5,})(?:\/(\d+))?$/);
    return m ? { wil: m[1], linea: m[2] || '' } : null;
  }

  /** Diferencia de precio SiteMinder ↔ Ulysses a partir de la cual se marca en rojo. */
  const TOLERANCIA_PRECIO = 0.05;

  /**
   * Cruce con SiteMinder: nombre de la habitación/tarifa en SiteMinder → tipo de Ulysses (el primero que case manda).
   * null = no se sabe (no se compara). Ajustable: el texto cambia según el canal.
   */
  const HABITACIONES_SM = [
    [/junior/i, 'Junior Suite'],
    [/family|familiar/i, null],
    [/suite/i, 'Suite'],
    [/triple/i, 'Triple'],
    [/extragrande|extra[ -]?large|\bking\b/i, 'King'],
    [/twin|2 camas|dos camas|two beds|2 beds/i, 'Twin'],
    [/balc/i, 'Doble con Balcón'],
    [/doble|double/i, 'Doble'],
  ];
  /** Señales dentro del nombre de la tarifa de SiteMinder. */
  const SM_TARIFA = {
    /** Canales cuyo nombre de tarifa dice de verdad si lleva desayuno (en Hotelbeds o GNA no se puede deducir). */
    canalesDesayuno: ['booking', 'expedia'],
    desayuno: /breakfast|desayuno/i,
    noReembolsable: /no reembolsable|non[ -]?refundable|no refundable/i,
  };

  /** SiteMinder: canal → canal de Ulysses (id de CANALES). GNA = nuestra web. */
  const SITEMINDER_CANALES = {
    'booking.com': 'booking',
    'expedia': 'expedia',
    'hotelbeds': 'hotelbeds',
    'gna hotel solutions': 'directo',
    'el corte ingles': 'corteingles',
  };
  /** Nombres de relleno de SiteMinder que no cuentan como huésped. */
  const NOMBRES_RELLENO = /^(tbaa\w*|unknown|unknow|unkown|desconocido)$/i;

  /** Depósitos rápidos «crédito Booking» (§6): canales a los que se les hace. */
  const DEPOSITOS = { canales: ['booking'] };

  /**
   * Peticiones del cliente y observaciones de recepción que se resumen en el Room rack.
   * Se buscan (sin tildes ni mayúsculas) en notas y observaciones.
   */
  const PETICIONES = [
    { re: /\bcuna\b|\bcrib\b|\bcot\b/, texto: 'Cuna' },
    { re: /sofa|plegatin|cama extra|extra bed/, texto: 'Cama extra / sofá' },
    { re: /camas separadas|dos camas|2 camas|twin beds|separate beds/, texto: 'Camas separadas' },
    { re: /king size|cama de matrimonio|matrimonial|cama de casal/, texto: 'Cama grande' },
    { re: /silencios|quiet/, texto: 'Habitación silenciosa' },
    { re: /\bfra\b|factura|invoice/, texto: 'Factura' },
    { re: /exent|exempt|exemto|sin tasa/, texto: 'Exento de tasa' },
    { re: /early arrival|llegada temprana|early check/, texto: 'Llegada temprana' },
    { re: /luggage|equipaje|maleta|koffer|gepack/, texto: 'Guardar maletas' },
    { re: /late check|salida tard/, texto: 'Salida tarde' },
    { re: /nino|nina|child|kid|bebe|baby|nens/, texto: 'Niños' },
  ];
  /** Observación que indica cambio de fechas pendiente. */
  const AVISO_MODIFICAR_FECHAS = /modificar fechas|cambiar fechas|change dates/;

  /** Avisos por hora del dispositivo (Checklist). minutos: cuánto dura el banner si no se cierra. */
  const AVISOS_HORA = [
    { id: 'puertas', hora: '23:00', minutos: 30, titulo: 'Puertas en 50', texto: 'Pon las puertas en 50 (círculo rojo con raya blanca).' },
    { id: 'cierre', hora: '02:00', minutos: 30, titulo: 'Hacer el cierre', texto: 'Son las 2:00: haz el cierre aunque falten check-ins.' },
  ];

  return {
    PRODUCTOS, PRODUCTOS_SIN_ASIGNACION, PENSIONES, TARIFA, CREDITO, HOTELBEDS, CORTE_INGLES, TASA,
    HABITACIONES_FIJAS, ULYSSES, enlaceUlysses, codigosUlysses, enlaceFacturaCreditos,
    TOLERANCIA_PRECIO, HABITACIONES_SM, SM_TARIFA, SITEMINDER_CANALES, NOMBRES_RELLENO, DEPOSITOS, PETICIONES, AVISO_MODIFICAR_FECHAS, AVISOS_HORA,
    CAPACIDADES,
    TIPOS_SIN_ASIGNACION_OBLIGATORIA,
    CANALES,
    CANAL_VACIO,
    CANAL_OTRO,
    PAGO_POR_CANAL,
    PRECIO,
    ESTADOS,
    PENSION_DESAYUNO,
    REVISION,
    COLUMNAS_EXTRA,
  };
});
