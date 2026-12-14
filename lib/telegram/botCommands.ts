/** Comandos publicados en el menú de Telegram (setMyCommands). */

export const TITULO_COMPRAS_ABASTECIMIENTO_TELEGRAM = 'COMPRAS Y ABASTECIMIENTO';

/** Bloque Compras y abastecimiento (orden del menú / y del picker nativo). */
export const TELEGRAM_COMANDOS_COMPRAS_ABASTECIMIENTO: Array<{
  command: string;
  description: string;
}> = [
  { command: 'procura', description: 'Solicitar material (procura de abastecimiento)' },
  { command: 'facturas', description: 'Foto o carga manual → Contabilidad + precarga almacén' },
  { command: 'credito', description: 'Créditos abiertos: vencimiento y marcar pagado' },
];

export const TELEGRAM_BOT_COMMANDS: Array<{ command: string; description: string }> = [
  { command: 'menu', description: 'Menú principal de Casa Inteligente' },
  { command: 'ayuda', description: 'Lista completa de comandos' },
  ...TELEGRAM_COMANDOS_COMPRAS_ABASTECIMIENTO,
  { command: 'agenda', description: 'Cumpleaños, citas y recordatorios (IA)' },
  { command: 'tecnico', description: 'Técnico de cámaras y redes (IA): /tecnico <pregunta>' },
  { command: 'ingreso', description: 'Ingreso a almacén: facturas del comprador, nota, sin nota' },
  { command: 'salida', description: 'Salida: obrero, despacho, traspaso o merma' },
  { command: 'bitacora', description: 'Bitácora de obra por nota de voz' },
  { command: 'agua', description: 'Registro agua: camión, PPM y litros' },
  { command: 'camion', description: 'Camión a granel: placa, fotos y m³' },
  { command: 'stock', description: 'Stock guiado o por obra/material' },
  { command: 'cancelar', description: 'Cancelar flujo y volver al menú' },
];

export const TELEGRAM_ALLOWED_UPDATES = ['message', 'callback_query'] as const;

function lineasComprasMenuTelegram(): string {
  return TELEGRAM_COMANDOS_COMPRAS_ABASTECIMIENTO.map((c) => {
    const hint =
      c.command === 'procura'
        ? 'solicitar material (ticket PR-…)'
        : c.command === 'credito'
          ? 'créditos abiertos y marcar pagado'
          : 'foto o manual → Contabilidad + precarga almacén';
    return `• /${c.command} — ${hint}`;
  }).join('\n');
}

/** Comandos visibles para un depositario, en el orden del menú. */
export const TELEGRAM_BOT_COMMANDS_DEPOSITARIO: Array<{ command: string; description: string }> = [
  { command: 'factura', description: 'Facturas precargadas por el comprador' },
  { command: 'ingreso', description: 'Ingreso: facturas del comprador, nota o sin nota' },
  { command: 'salida', description: 'Salida: obrero, despacho, traspaso o merma' },
  { command: 'formato', description: 'Plantilla de un mensaje (sin internet)' },
  { command: 'agua', description: 'Registro agua: camión, PPM y litros' },
  { command: 'camion', description: 'Camión a granel: placa, fotos y m³' },
  { command: 'stock', description: 'Stock guiado o por obra/material' },
  { command: 'cancelar', description: 'Cancelar flujo y volver al menú' },
];

/** Comandos que puede usar un depositario (los visibles en su menú). */
export const COMANDOS_DEPOSITARIO_PERMITIDOS = new Set(
  TELEGRAM_BOT_COMMANDS_DEPOSITARIO.map((c) => c.command),
);

export const MENSAJE_NO_DISPONIBLE_DEPOSITARIO =
  '⛔ Esa función no está disponible para el depositario. Use /factura, /ingreso, /salida, /formato, /agua, /camion o /stock.';

/**
 * Texto HTML de /menu (una sola fuente para no divergir del menú nativo).
 * Para un depositario se omite la sección de procuras.
 */
export const COMANDOS_COMPRADOR_OMITIDOS = new Set(['procura', 'bitacora', 'ingreso', 'salida']);

/** Menú nativo de Telegram para el comprador: sin procura, bitácora, ingreso ni salida. */
export const TELEGRAM_BOT_COMMANDS_COMPRADOR: Array<{ command: string; description: string }> = [
  ...TELEGRAM_BOT_COMMANDS.filter((c) => !COMANDOS_COMPRADOR_OMITIDOS.has(c.command)),
  { command: 'nota', description: 'Cargar nota de entrega (foto o manual)' },
].sort((a, b) => a.command.localeCompare(b.command));

export function mensajeMenuTelegram(opts?: { depositario?: boolean; comprador?: boolean }): string {
  if (opts?.comprador) {
    return (
      '🏠 <b>Casa Inteligente</b>\n\n' +
      '<b>Facturas y notas</b>\n' +
      '• /facturas — foto de la factura\n' +
      '• /nota — foto de la nota de entrega\n' +
      '• /credito — créditos abiertos y marcar pagado\n\n' +
      '<b>Campo</b>\n' +
      '• /agua — camión, PPM, litros\n' +
      '• /camion — camión a granel (arena, piedra)\n\n' +
      '<b>Consultas</b>\n' +
      '• /stock — guiado (entidad → obra → almacén)\n\n' +
      '<b>Agenda personal</b>\n' +
      '• /agenda — guardar o consultar fechas especiales (IA)\n\n' +
      '<b>Técnico de dispositivos</b>\n' +
      '• /tecnico &lt;pregunta&gt; — cámaras, grabadores, PoE y redes (IA)\n\n' +
      '• /cancelar — volver al menú'
    );
  }
  if (opts?.depositario) {
    return (
      '🏠 <b>Casa Inteligente</b>\n\n' +
      TELEGRAM_BOT_COMMANDS_DEPOSITARIO.map((c) => `• /${c.command} — ${c.description}`).join('\n')
    );
  }
  const compras = `<b>${TITULO_COMPRAS_ABASTECIMIENTO_TELEGRAM}</b>\n${lineasComprasMenuTelegram()}\n\n`;
  return (
    '🏠 <b>Casa Inteligente</b>\n\n' +
    compras +
    '<b>Ingresos almacén</b>\n' +
    '• /ingreso — facturas del comprador, nota o sin nota\n\n' +
    '<b>Salidas</b>\n' +
    '• /salida — obrero, despacho, traspaso o merma\n\n' +
    '<b>Campo</b>\n' +
    '• /bitacora — nota de voz · /agua — camión, PPM, litros\n' +
    '• /camion — camión a granel (arena, piedra)\n\n' +
    '<b>Consultas</b>\n' +
    '• /stock — guiado (entidad → obra → almacén)\n' +
    '• /stock &lt;obra&gt; o /stock &lt;material&gt;\n\n' +
    '<b>Agenda personal</b>\n' +
    '• /agenda — guardar o consultar fechas especiales (IA)\n' +
    '• /limpiar_agenda — borrar historial del chat\n\n' +
    '<b>Técnico de dispositivos</b>\n' +
    '• /tecnico &lt;pregunta&gt; — cámaras, grabadores, PoE y redes (IA)\n\n' +
    '• /cancelar — volver al menú'
  );
}

/** Texto HTML de /ayuda. Para un depositario se omite la procura. */
export function mensajeAyudaTelegram(opts?: { depositario?: boolean; comprador?: boolean }): string {
  if (opts?.comprador) {
    return (
      '<b>Comandos Casa Inteligente</b>\n\n' +
      '<b>Facturas</b>: /facturas (foto)\n' +
      '<b>Notas de entrega</b>: /nota (foto)\n' +
      '<b>Créditos</b>: /credito\n' +
      '<b>Campo</b>: /agua /camion\n' +
      '<b>Agenda</b>: /agenda /limpiar_agenda\n' +
      '<b>Técnico IA</b>: /tecnico\n' +
      '<b>Stock</b>: /stock\n\n' +
      '/menu — menú · /cancelar — reiniciar'
    );
  }
  if (opts?.depositario) {
    return mensajeMenuTelegram({ depositario: true });
  }
  const compras = `<b>${TITULO_COMPRAS_ABASTECIMIENTO_TELEGRAM}</b>\n/procura /facturas /credito\n\n`;
  return (
    '<b>Comandos Casa Inteligente</b>\n\n' +
    compras +
    '<b>Ingresos</b>: /ingreso\n' +
    '<b>Salidas</b>: /salida\n' +
    '<b>Formato fijo</b> (obra sin señal): /formato\n' +
    '<b>Campo</b>: /bitacora /agua /camion\n' +
    '<b>Agenda</b>: /agenda /limpiar_agenda\n' +
    '<b>Técnico IA</b>: /tecnico ¿cuántos W consume la H9c?\n' +
    '<b>Stock</b>: /stock · /stock rancho flamboyant · /stock cemento\n\n' +
      '<b>Atajos</b> (sin menú): /nota /entrada /ingresofactura /egreso\n\n' +
    '/menu — menú · /cancelar — reiniciar'
  );
}

export const MENSAJE_MENU_TELEGRAM = mensajeMenuTelegram();
export const MENSAJE_AYUDA_TELEGRAM = mensajeAyudaTelegram();

export const MENSAJE_PROCURA_SOLO_NO_DEPOSITARIO =
  '⛔ Los depositarios no piden procuras. Usa /ingreso, /salida o /stock.';

/** Comandos retirados del menú (responden con aviso, no ejecutan flujo). */
export const TELEGRAM_COMANDOS_RETIRADOS = new Set([
  'compras',
  'comprasdia',
  'comprassemana',
  'comprasmes',
  'recepcion',
  'ingresosinnota',
  'liberar',
  'salidaalmacen',
  'salidaobra',
  'despacho',
  'traspaso',
  'obra',
  'proyecto',
  'gasto',
  'avance',
  'memoria',
  'estado',
]);

export const MENSAJE_COMANDO_RETIRADO_TELEGRAM =
  '⚠️ Este comando ya no está en el bot.\nUsa /menu o /ingreso · /salida · /stock según lo que necesites.';
