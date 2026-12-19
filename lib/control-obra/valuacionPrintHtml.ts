import { formatPorcentaje, formatUsd } from '@/lib/control-obra/calcularAvance';
import {
  buildDocumentoPrintToolbarHtml,
  documentoPrintToolbarStyles,
  type DocumentoPrintShare,
} from '@/lib/contabilidad/documentoPrintShare';
import {
  filasExcelMediciones,
  filasExcelPartidas,
  resumenValuacion,
  type ValuacionExportInput,
} from '@/lib/control-obra/exportarValuacion';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export type ValuacionPrintInput = ValuacionExportInput & {
  generadoAt: string;
  autoPrint?: boolean;
  share?: DocumentoPrintShare | null;
};

export function buildValuacionPrintHtml(input: ValuacionPrintInput): string {
  const resumen = resumenValuacion(input);
  const partidas = filasExcelPartidas(input.partidas);
  const mediciones = filasExcelMediciones(input.partidas, input.mediciones);
  const muestra = input.obra.es_muestra;
  const autoPrintScript = input.autoPrint
    ? `<script>window.addEventListener('load',function(){setTimeout(function(){window.print()},400)});</script>`
    : '';

  const filasPartidas = partidas
    .map(
      (p) => `<tr>
        <td class="mono">${escapeHtml(p.Código)}</td>
        <td>${escapeHtml(p.Descripción)}</td>
        <td>${escapeHtml(p.Unidad)}</td>
        <td class="num">${p.Contratado}</td>
        <td class="num">${p.Acumulado}</td>
        <td class="num">${p['Saldo disp.']}</td>
        <td class="num">${p['% contrato']}</td>
        <td class="num">${p['P.U. USD']}</td>
      </tr>`,
    )
    .join('');

  const filasMed = mediciones
    .map(
      (m) => `<tr>
        <td>${escapeHtml(m.Fecha)}</td>
        <td class="mono">${escapeHtml(m.Código)}</td>
        <td>${escapeHtml(m.Descripción)}</td>
        <td class="num">${m.Cantidad}</td>
        <td class="num">${m['Importe USD']}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Valuación · ${escapeHtml(input.obra.nombre)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; background: #fff; }
    main { max-width: 210mm; margin: 0 auto; padding: 24px 20px 48px; }
    h1 { font-size: 22px; margin: 0 0 4px; }
    .sub { color: #475569; font-size: 13px; margin: 0 0 16px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 18px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #f8fafc; }
    .kpi span { display: block; font-size: 11px; color: #64748b; }
    .kpi strong { font-size: 15px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #e2e8f0; font-size: 11px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .mono { font-family: ui-monospace, monospace; }
    h2 { font-size: 14px; margin: 22px 0 8px; }
    .note { font-size: 12px; color: #475569; line-height: 1.45; }
    .brand { margin-top: 24px; font-size: 11px; color: #64748b; }
    ${documentoPrintToolbarStyles()}
    @media print { body { background: #fff; } }
    @media (max-width: 640px) { .kpis { grid-template-columns: 1fr 1fr; } }
  </style>
</head>
<body>
  ${buildDocumentoPrintToolbarHtml(input.share)}
  <main>
    <p class="brand">Casa Inteligente · Ejecución y Control de Obra</p>
    <h1>Valuación de avance</h1>
    <p class="sub">${escapeHtml(input.obra.nombre)}${input.obra.ubicacion ? ` · ${escapeHtml(input.obra.ubicacion)}` : ''}${muestra ? ' · Muestra sin costo' : ''} · ${escapeHtml(input.generadoAt)}</p>
    <div class="kpis">
      <div class="kpi"><span>Contratado</span><strong>${escapeHtml(formatUsd(resumen.contratadoUsd))}</strong></div>
      <div class="kpi"><span>Acumulado</span><strong>${escapeHtml(formatUsd(resumen.acumuladoUsd))}</strong></div>
      <div class="kpi"><span>% físico</span><strong>${escapeHtml(formatPorcentaje(resumen.pctFisico))}</strong></div>
      <div class="kpi"><span>${muestra ? 'Bruto' : 'Neto'}</span><strong>${escapeHtml(formatUsd(muestra ? resumen.brutoMediciones : resumen.netoUsd))}</strong></div>
    </div>
    <h2>Partidas</h2>
    <table>
      <thead><tr><th>Cód.</th><th>Descripción</th><th>Und</th><th class="num">Contratado</th><th class="num">Acumulado</th><th class="num">Saldo</th><th class="num">%</th><th class="num">P.U.</th></tr></thead>
      <tbody>${filasPartidas || '<tr><td colspan="8">Sin partidas</td></tr>'}</tbody>
    </table>
    <h2>Deducciones (bruto → neto)</h2>
    <p class="note">Bruto ${escapeHtml(formatUsd(resumen.brutoMediciones))} − retención ${resumen.retencionPct}% (${escapeHtml(formatUsd(resumen.retencionUsd))}) − anticipo ${resumen.anticipoPct}% (${escapeHtml(formatUsd(resumen.anticipoUsd))}) = Neto ${escapeHtml(formatUsd(resumen.netoUsd))}.</p>
    ${muestra ? '<p class="note">Esta obra es una muestra sin costo: retención y anticipo están en 0 % (neto = bruto).</p>' : ''}
    <h2>Mediciones</h2>
    <table>
      <thead><tr><th>Fecha</th><th>Cód.</th><th>Descripción</th><th class="num">Cantidad</th><th class="num">Importe</th></tr></thead>
      <tbody>${filasMed || '<tr><td colspan="5">Sin mediciones</td></tr>'}</tbody>
    </table>
    <p class="brand">Casa Inteligente · ${escapeHtml(new Date().toLocaleString('es-VE'))}</p>
  </main>
  ${autoPrintScript}
</body>
</html>`;
}

export function abrirValuacionVentana(input: ValuacionPrintInput): void {
  const html = buildValuacionPrintHtml(input);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const w = window.open(url, '_blank', 'noopener,noreferrer');
  if (!w) {
    URL.revokeObjectURL(url);
    throw new Error('El navegador bloqueó la ventana emergente. Permita pop-ups para ver el PDF.');
  }
  w.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
}
