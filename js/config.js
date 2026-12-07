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
      r.balance > 0.004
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

  /** Pensión con desayuno incluido. */
  const PENSION_DESAYUNO = 'Alojamiento y Desayuno';

  return {
    CAPACIDADES,
    TIPOS_SIN_ASIGNACION_OBLIGATORIA,
    CANALES,
    CANAL_VACIO,
    CANAL_OTRO,
    PAGO_POR_CANAL,
    PRECIO,
    ESTADOS,
    PENSION_DESAYUNO,
  };
});
