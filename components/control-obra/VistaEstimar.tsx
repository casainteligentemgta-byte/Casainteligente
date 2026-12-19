'use client';

import { FileSpreadsheet, FileText } from 'lucide-react';
import {
  formatCantidad,
  formatPorcentaje,
  formatUsd,
  porcentajeContrato,
  saldoDisponible,
} from '@/lib/control-obra/calcularAvance';
import { resumenValuacion } from '@/lib/control-obra/exportarValuacion';
import type { MedicionControl, ObraControl, PartidaControl } from '@/lib/control-obra/tipos';

type Props = {
  obra: ObraControl;
  partidas: PartidaControl[];
  mediciones: MedicionControl[];
  onExcel: () => void;
  onPdf: () => void;
};

export default function VistaEstimar({ obra, partidas, mediciones, onExcel, onPdf }: Props) {
  const r = resumenValuacion({ obra, partidas, mediciones });
  const activas = partidas.filter((p) => p.activa);

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Estimar · valuación neta</h2>
            <p className="mt-0.5 text-[11px] text-[var(--label-tertiary)]">
              Neto = bruto − retención {obra.porcentaje_retencion}% − anticipo {obra.porcentaje_anticipo}%.
            </p>
          </div>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={onExcel}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--ios-green)]/15 px-2 text-[11px] font-medium text-[var(--ios-green)]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />
              Excel
            </button>
            <button
              type="button"
              onClick={onPdf}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--ios-blue)]/15 px-2 text-[11px] font-medium text-[var(--ios-blue)]"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden />
              PDF
            </button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Kpi label="Bruto" value={formatUsd(r.brutoMediciones)} />
          <Kpi label="Neto" value={formatUsd(r.netoUsd)} />
          <Kpi label="Retención" value={formatUsd(r.retencionUsd)} />
          <Kpi label="Anticipo" value={formatUsd(r.anticipoUsd)} />
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[11px]">
            <thead className="bg-[var(--bg-tertiary)] text-[var(--label-tertiary)]">
              <tr>
                <th className="px-2 py-1.5 font-medium">Cód.</th>
                <th className="px-2 py-1.5 font-medium">Partida</th>
                <th className="px-2 py-1.5 font-medium">Saldo</th>
                <th className="px-2 py-1.5 font-medium">%</th>
                <th className="px-2 py-1.5 font-medium">P.U.</th>
              </tr>
            </thead>
            <tbody>
              {activas.map((p) => (
                <tr key={p.id} className="border-t border-[var(--separator)]">
                  <td className="px-2 py-1.5 font-mono font-semibold">{p.codigo}</td>
                  <td className="max-w-[160px] truncate px-2 py-1.5 text-[var(--label-secondary)]">{p.descripcion}</td>
                  <td className="px-2 py-1.5 tabular-nums">
                    {formatCantidad(
                      p.saldo_disponible ?? saldoDisponible(p.cantidad_contratada, p.cantidad_acumulada),
                      p.unidad,
                    )}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums">
                    {formatPorcentaje(
                      p.porcentaje_contrato ?? porcentajeContrato(p.cantidad_contratada, p.cantidad_acumulada),
                    )}
                  </td>
                  <td className="px-2 py-1.5 tabular-nums">{formatUsd(p.precio_unitario)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-[var(--bg-tertiary)] px-2 py-1.5">
      <p className="truncate text-[10px] text-[var(--label-tertiary)]">{label}</p>
      <p className="truncate text-[12px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}
