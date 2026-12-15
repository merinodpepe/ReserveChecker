/*
 * Turno de noche · Guía del turno: solo los pasos de la checklist del hotel que la web automatiza, en orden.
 * Lo que no tiene herramienta (puertas, cubos, caja…) no aparece; las horas clave salen como aviso (config.AVISOS_HORA).
 * pestana: dónde está la herramienta · modo/ancla: a qué parte de la pestaña lleva · informes: lo que necesita cargado.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).checklistDatos = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const GUIA = [
    { id: 'g-reservas', seccion: '§3', titulo: 'Reservas que han entrado: apuntarlas y revisarlas', pestana: 'reservas', informes: ['summary'] },
    { id: 'g-cruce', seccion: '§3–6', titulo: 'Cruzar las reservas con SiteMinder (extra): lo que no coincide', pestana: 'cruce', informes: ['summary', 'siteminder'],
      nota: 'Opcional. Con el informe de habitaciones de SiteMinder compara también tipo, personas y desayuno.' },
    { id: 'g-salidas', seccion: '§4', titulo: 'Salidas: imprimir copia pintada y copia para cocina', pestana: 'salidas', informes: ['salidas'],
      nota: 'Antes del cierre la fecha es tomorrow; después, today.' },
    { id: 'g-roomrack', seccion: '§5', titulo: 'Room rack: forma de pago en cada welcome', pestana: 'roomrack', informes: ['inhouse'] },
    { id: 'g-siteminder', seccion: '§6', titulo: 'Comparar SiteMinder con Ulysses', pestana: 'llegadas', modo: 'comparacion', informes: ['siteminder', 'llegadas'] },
    { id: 'g-arrivals', seccion: '§6–7', titulo: 'Arrivals: depósitos, especiales, tick e imprimir', pestana: 'llegadas', modo: 'arrivals', informes: ['llegadas'] },
    { id: 'g-mossos', seccion: '§8', titulo: 'Limpiar el txt de Mossos', pestana: 'mossos' },
    { id: 'g-creditos', seccion: '§10', titulo: 'Cerrar los créditos con su FRA (FO…)', pestana: 'salidas', ancla: 'creditos', informes: ['salidas'] },
    { id: 'g-nota', seccion: 'Final', titulo: 'Nota para el jefe de mañana', pestana: 'nota' },
  ];

  const todosLosPasos = () => GUIA.map((p) => Object.assign({ bloque: p.seccion, texto: p.titulo }, p));

  return { GUIA, todosLosPasos };
});
