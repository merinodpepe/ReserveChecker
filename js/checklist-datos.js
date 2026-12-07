/*
 * Turno de noche · Contenido de la checklist (guía del hotel §1–§11).
 * pestana: id de la pestaña con herramienta para ese paso · nota: recordatorio debajo del paso.
 * Para cambiar textos o añadir pasos, edita aquí (los id deben ser únicos).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.RC = root.RC || {}).checklistDatos = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const BLOQUES = [
    { id: 'b1', titulo: '1. Inicio', pasos: [
      { id: 'p1-1', texto: 'Recibir la información del turno' },
      { id: 'p1-2', texto: 'Revisar impresora y datáfonos' },
      { id: 'p1-3', texto: 'Cargar los móviles' },
      { id: 'p1-4', texto: 'Revisar los check-ins que faltan (carpeta 1)' },
    ] },
    { id: 'b2', titulo: '2. Puertas', pasos: [
      { id: 'p2-1', texto: '23:00 · Puertas en 50 (círculo rojo con raya blanca)', hora: '23:00' },
    ] },
    { id: 'b3', titulo: '3. Reservas, llegadas y cocina', pasos: [
      { id: 'p3-1', texto: 'Separar las reservas de mañana antes de revisar' },
      { id: 'p3-2', texto: 'Revisar las llegadas con firmita', pestana: 'reservas' },
      { id: 'p3-3', texto: 'Sacar del carpetero las de mañana y dejarlas en stand by' },
      { id: 'p3-4', texto: 'Cargos de cocina como «cafetería» (agua 4 €) en la factura del cliente, no en la de Expedia' },
      { id: 'p3-5', texto: 'Grapar el papel al welcome' },
    ] },
    { id: 'b4', titulo: '4. Listados', pasos: [
      { id: 'p4-1', texto: 'Salidas por habitación: copia pintada y copia para cocina', pestana: 'salidas', nota: 'Antes del cierre la fecha es tomorrow; después, today.' },
      { id: 'p4-2', texto: 'Service (tomorrow)' },
      { id: 'p4-3', texto: 'service_by_date (de mañana a fin de mes)' },
      { id: 'p4-4', texto: 'A cocina: Service, service_by_date y salidas sin pintar' },
    ] },
    { id: 'b5', titulo: '5. Room rack', pasos: [
      { id: 'p5-1', texto: 'Forma de pago en cada welcome', pestana: 'roomrack' },
      { id: 'p5-2', texto: 'P.D con balance 0', pestana: 'roomrack' },
      { id: 'p5-3', texto: 'Marcar «No ref»', pestana: 'roomrack' },
      { id: 'p5-4', texto: 'Girar las reservas a crédito', pestana: 'roomrack' },
      { id: 'p5-5', texto: 'Marcar cada welcome como revisado', pestana: 'roomrack' },
    ] },
    { id: 'b6', titulo: '6. Llegadas de mañana', pasos: [
      { id: 'p6-1', texto: 'Revisar el email' },
      { id: 'p6-2', texto: 'SiteMinder mañana–mañana y comparar con Ulysses', pestana: 'llegadas' },
      { id: 'p6-3', texto: 'Cancelaciones y modificaciones con su email', pestana: 'llegadas' },
      { id: 'p6-4', texto: 'Tickear contra Ulysses', pestana: 'llegadas' },
      { id: 'p6-5', texto: 'Proforma o reserva', pestana: 'llegadas' },
      { id: 'p6-6', texto: 'Depósitos', pestana: 'llegadas' },
      { id: 'p6-7', texto: 'Ordenar alfabéticamente', pestana: 'llegadas' },
    ] },
    { id: 'b7', titulo: '7. Arrivals', pasos: [
      { id: 'p7-1', texto: 'Asignar las especiales', pestana: 'llegadas' },
      { id: 'p7-2', texto: 'Comparar el papel con Ulysses', pestana: 'llegadas' },
      { id: 'p7-3', texto: 'Tick en cada llegada', pestana: 'llegadas' },
      { id: 'p7-4', texto: 'Imprimir arrivals', pestana: 'llegadas' },
      { id: 'p7-5', texto: 'Grapar en la carpeta 1' },
    ] },
    { id: 'b8', titulo: '8. Auditoría y Mossos', pasos: [
      { id: 'p8-1', texto: 'Esperar check-ins hasta las 2:00 (después, cierre aunque falten)', hora: '02:00' },
      { id: 'p8-2', texto: 'Auditoría nocturna' },
      { id: 'p8-3', texto: 'Cerrar los depósitos pendientes' },
      { id: 'p8-4', texto: 'Los 3 informes de emergencia' },
      { id: 'p8-5', texto: 'txt de Mossos', pestana: 'mossos' },
      { id: 'p8-6', texto: 'Revisar «desti/.» sin inventar', pestana: 'mossos' },
      { id: 'p8-7', texto: 'In House post-cierre por habitación' },
      { id: 'p8-8', texto: 'HSK' },
      { id: 'p8-9', texto: 'Subir a la web de Mossos' },
      { id: 'p8-10', texto: 'Comprobante en vertical + captura con fecha' },
      { id: 'p8-11', texto: 'Carpetero Mossos' },
    ] },
    { id: 'b9', titulo: '9. Caja', pasos: [
      { id: 'p9-1', texto: 'Proformas cobradas antes del cierre → bandeja 5' },
      { id: 'p9-2', texto: 'Excel de caja (no borrar el efectivo apuntado)' },
      { id: 'p9-3', texto: 'TC' },
      { id: 'p9-4', texto: 'Imprimir y recortar las tiras' },
      { id: 'p9-5', texto: 'Botón «Ir a facturación» (es un botón de Ulysses, no una pestaña)' },
      { id: 'p9-6', texto: 'Empresa: NIF intracomunitario, ¡precio y cómo han pagado!' },
    ] },
    { id: 'b10', titulo: '10. Créditos y archivo', pasos: [
      { id: 'p10-1', texto: 'Cerrar folios a crédito con el importe del room rack', pestana: 'salidas', ancla: 'creditos' },
      { id: 'p10-2', texto: 'FRA completo con FO', pestana: 'salidas', ancla: 'creditos' },
      { id: 'p10-3', texto: 'Cashier Posting (×2) y Summary (×1); si no cuadra, a la nota para el jefe', pestana: 'nota' },
      { id: 'p10-4', texto: 'Bandeja 5 y cajón 1' },
    ] },
    { id: 'b11', titulo: '11. Revisión final de reservas', pasos: [
      { id: 'p11-1', texto: 'Última bandeja' },
      { id: 'p11-2', texto: 'Comprobar en el sistema', pestana: 'reservas' },
      { id: 'p11-3', texto: 'Des+, No ref y tipo de habitación', pestana: 'reservas' },
      { id: 'p11-4', texto: 'Especiales asignadas', pestana: 'reservas' },
      { id: 'p11-5', texto: 'Segmento y recuadro Self/empresa' },
      { id: 'p11-6', texto: '«Revisión pendiente» → «Sin tipo»', pestana: 'reservas' },
      { id: 'p11-7', texto: 'Ordenar en los 3 carpeteros', pestana: 'reservas' },
    ] },
  ];

  /** Pasos del camión de la basura. */
  const BASURA = [
    'Bajar los 3 cubos grises al -1.',
    'Dejarlos en el hueco de la izquierda.',
    'El marrón, donde quepa.',
    'Volver a recepción y seguir con el paso en el que estabas.',
  ];

  const todosLosPasos = () => BLOQUES.flatMap((b) => b.pasos.map((p) => Object.assign({ bloque: b.titulo }, p)));

  return { BLOQUES, BASURA, todosLosPasos };
});
