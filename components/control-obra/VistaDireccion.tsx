'use client';

import { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import {
  formatCantidad,
  formatPorcentaje,
  formatUsd,
  porcentajeContrato,
  saldoDisponible,
} from '@/lib/control-obra/calcularAvance';
import { resumenValuacion } from '@/lib/control-obra/exportarValuacion';
import type { MedicionControl, ObraControl, PartidaControl, UnidadPartidaObra } from '@/lib/control-obra/tipos';
import { UNIDADES_PARTIDA } from '@/lib/control-obra/tipos';

type Props = {
  obra: ObraControl;
  partidas: PartidaControl[];
  mediciones: MedicionControl[];
  readOnly?: boolean;
  onExcel: () => void;
  onPdf: () => void;
  onGuardarPartida?: (input: {
    codigo: string;
    descripcion: string;
    unidad: UnidadPartidaObra;
    cantidad_contratada: number;
    precio_unitario: number;
    disciplina?: string;
  }) => Promise<void>;
  onAprobarMuestra?: () => Promise<void>;
};

export default function VistaDireccion({
  obra,
  partidas,
  mediciones,
  readOnly,
  onExcel,
  onPdf,
  onGuardarPartida,
  onAprobarMuestra,
}: Props) {
  const r = resumenValuacion({ obra, partidas, mediciones });
  const [codigo, setCodigo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [unidad, setUnidad] = useState<UnidadPartidaObra>('UND');
  const [cantidad, setCantidad] = useState('');
  const [precio, setPrecio] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aprobando, setAprobando] = useState(false);

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Tablero de dirección</h2>
            <p className="truncate text-[11px] text-[var(--label-tertiary)]">
              {obra.es_muestra ? 'Muestra sin costo' : obra.estado.replace('_', ' ')}
              {obra.ubicacion ? ` · ${obra.ubicacion}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={onExcel}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--ios-green)]/15 px-2 text-[11px] font-medium text-[var(--ios-green)]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden />
              Excel (.xlsx)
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
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Kpi label="Bruto hoy" value={formatUsd(r.brutoMediciones)} />
          <Kpi label="Neto hoy" value={formatUsd(r.netoUsd)} />
          <Kpi label="% físico" value={formatPorcentaje(r.pctFisico)} />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Kpi label="Contratado" value={formatUsd(r.contratadoUsd)} />
          <Kpi label="Saldo USD" value={formatUsd(r.saldoUsd)} />
        </div>
        <p className="mt-2 text-[10px] leading-snug text-[var(--label-tertiary)]">
          Deducciones: retención {formatUsd(r.retencionUsd)} + anticipo {formatUsd(r.anticipoUsd)}.
        </p>
        {obra.es_muestra && onAprobarMuestra && !readOnly ? (
          <button
            type="button"
            disabled={aprobando}
            onClick={() => {
              setAprobando(true);
              void onAprobarMuestra()
                .then(() => setAviso('Convertida a obra real.'))
                .catch((err: unknown) => setAviso(err instanceof Error ? err.message : 'No se pudo convertir.'))
                .finally(() => setAprobando(false));
            }}
            className="mt-3 h-10 w-full rounded-xl bg-[var(--ios-green)] text-[13px] font-semibold text-white"
          >
            {aprobando ? 'Convirtiendo…' : 'Aprobar y convertir a obra real'}
          </button>
        ) : null}
      </section>

      <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
        <h3 className="text-[13px] font-semibold">Avance por partida</h3>
        <ul className="mt-2 space-y-2">
          {partidas.map((p) => {
            const pct = p.porcentaje_contrato ?? porcentajeContrato(p.cantidad_contratada, p.cantidad_acumulada);
            const saldo = p.saldo_disponible ?? saldoDisponible(p.cantidad_contratada, p.cantidad_acumulada);
            return (
              <li key={p.id} className="min-w-0">
                <div className="flex min-w-0 items-center justify-between gap-2 text-[12px]">
                  <span className="min-w-0 truncate font-mono font-semibold">{p.codigo}</span>
                  <span className="shrink-0 tabular-nums text-[var(--label-secondary)]">{formatPorcentaje(pct)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--bg-tertiary)]">
                  <div
                    className="h-full rounded-full bg-[var(--ios-blue)]"
                    style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                  />
                </div>
                <p className="mt-0.5 truncate text-[10px] text-[var(--label-tertiary)]">
                  {p.descripcion} · saldo {formatCantidad(saldo, p.unidad)}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      {readOnly || !onGuardarPartida ? null : (
        <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
          <h3 className="text-[13px] font-semibold">Nueva partida</h3>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Código"
              className="h-9 min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[13px]"
            />
            <select
              value={unidad}
              onChange={(e) => setUnidad(e.target.value as UnidadPartidaObra)}
              className="h-9 min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-2 text-[13px]"
            >
              {UNIDADES_PARTIDA.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <input
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Descripción"
            className="mt-2 h-9 w-full min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[13px]"
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input
              inputMode="decimal"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              placeholder="Cantidad"
              className="h-9 min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[13px]"
            />
            <input
              inputMode="decimal"
              value={precio}
              onChange={(e) => setPrecio(e.target.value)}
              placeholder="P.U. USD"
              className="h-9 min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[13px]"
            />
          </div>
          <button
            type="button"
            disabled={guardando}
            onClick={() => {
              const n = Number(String(cantidad).replace(',', '.'));
              const pu = Number(String(precio).replace(',', '.'));
              if (!codigo.trim() || !descripcion.trim() || !Number.isFinite(n) || n <= 0) {
                setAviso('Indique código, descripción y cantidad.');
                return;
              }
              setGuardando(true);
              void onGuardarPartida({
                codigo: codigo.trim(),
                descripcion: descripcion.trim(),
                unidad,
                cantidad_contratada: n,
                precio_unitario: Number.isFinite(pu) ? pu : 0,
              })
                .then(() => {
                  setCodigo('');
                  setDescripcion('');
                  setCantidad('');
                  setPrecio('');
                  setAviso('Partida creada.');
                })
                .catch((err: unknown) => setAviso(err instanceof Error ? err.message : 'No se pudo guardar.'))
                .finally(() => setGuardando(false));
            }}
            className="mt-2 h-9 w-full rounded-xl bg-[var(--bg-tertiary)] text-[12px] font-semibold text-[var(--ios-blue)]"
          >
            {guardando ? 'Guardando…' : 'Añadir partida'}
          </button>
          {aviso ? <p className="mt-2 text-[11px] text-[var(--ios-teal)]">{aviso}</p> : null}
        </section>
      )}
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
