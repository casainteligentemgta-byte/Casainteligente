/**
 * Comandos del menú de Telegram (BotFather / setMyCommands).
 * Mantener sincronizado con lib/telegram/botCommands.ts
 */
export const TELEGRAM_COMANDOS_COMPRAS_ABASTECIMIENTO = [
  { command: 'procura', description: 'Solicitar material (procura de abastecimiento)' },
  { command: 'facturas', description: 'Foto/PDF factura → Contabilidad + precarga almacén' },
  { command: 'credito', description: 'Créditos abiertos: vencimiento y marcar pagado' },
];

export const TELEGRAM_BOT_COMMANDS = [
  { command: 'menu', description: 'Menú principal de Casa Inteligente' },
  { command: 'ayuda', description: 'Lista completa de comandos' },
  ...TELEGRAM_COMANDOS_COMPRAS_ABASTECIMIENTO,
  { command: 'ingreso', description: 'Menú ingreso: factura, nota, sin nota, precargadas' },
  { command: 'salida', description: 'Menú salida: obrero en obra, despacho o traspaso' },
  { command: 'bitacora', description: 'Bitácora de obra por nota de voz' },
  { command: 'agua', description: 'Registro agua: camión, PPM y litros' },
  { command: 'camion', description: 'Camión a granel: placa, fotos y m³' },
  { command: 'stock', description: 'Stock guiado o por obra/material' },
  { command: 'cancelar', description: 'Cancelar flujo y volver al menú' },
];

export const TELEGRAM_ALLOWED_UPDATES = ['message', 'callback_query'];
