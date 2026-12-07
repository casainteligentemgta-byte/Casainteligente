'use client';

import { useState } from 'react';
import { Filter, X } from 'lucide-react';
import type { FiltrosFacturaCanal } from '@/lib/contabilidad/filtrosFacturaCanal';
import {
  CHIPS_FILTRO_CANAL,
  camposDeChip,
  chipFiltroActivo,
  resumenChipFiltro,
  type CampoFiltroCanal,
  type ChipFiltroCanalId,
} from '@/lib/contabilidad/chipsFiltrosFacturaCanal';

const inputClass =
  'w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-600 outline-none focus:border-sky-500/50';

type Props = {
  filtros: FiltrosFacturaCanal;
  onCambiar: (campo: CampoFiltroCanal, valor: string) => void;
  hayFiltrosActivos: boolean;
  onLimpiar: () => void;
  totalLineas: number;
  totalFacturas: number;
  /** Solo para pruebas/capturas: chip abierto al montar. */
  chipInicial?: ChipFiltroCanalId | null;
};

/**
 * Panel de filtros compacto: una fila de chips (se envuelve en móvil) y, debajo,
 * solo el editor del chip seleccionado.
 */
export default function FiltrosCanalChips({
  filtros,
  onCambiar,
  hayFiltrosActivos,
  onLimpiar,
  totalLineas,
  totalFacturas,
  chipInicial = null,
}: Props) {
  const [activo, setActivo] = useState<ChipFiltroCanalId | null>(chipInicial);
  const chipActivo = CHIPS_FILTRO_CANAL.find((c) => c.id === activo) ?? null;

  const borrarChip = (id: ChipFiltroCanalId) => {
    for (const campo of camposDeChip(id)) onCambiar(campo, '');
  };

  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/70 p-4 mb-6">
      <div className="flex items-center gap-2 mb-3">
        <Filter className="h-4 w-4 text-violet-400" />
        <p className="text-xs font-bold uppercase text-zinc-400">Filtros</p>
        {hayFiltrosActivos ? (
          <button
            type="button"
            onClick={() => {
              onLimpiar();
              setActivo(null);
            }}
            className="ml-auto text-[11px] text-zinc-500 hover:text-white"
          >
            Limpiar filtros
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtros">
        {CHIPS_FILTRO_CANAL.map((chip) => {
          const seleccionado = chip.id === activo;
          const conValor = chipFiltroActivo(chip, filtros);
          const resumen = conValor ? resumenChipFiltro(chip, filtros) : '';
          const tono = seleccionado
            ? 'border-violet-400/70 bg-violet-500/20 text-white'
            : conValor
              ? 'border-violet-500/40 bg-violet-500/10 text-violet-100'
              : 'border-white/10 bg-black/30 text-zinc-300 hover:bg-white/5';
          return (
            <span
              key={chip.id}
              className={`inline-flex items-center rounded-full border text-[11px] font-semibold transition-colors ${tono}`}
            >
              <button
                type="button"
                aria-pressed={seleccionado}
                onClick={() => setActivo(seleccionado ? null : chip.id)}
                className={`inline-flex items-center gap-1.5 py-1.5 ${conValor ? 'pl-3 pr-1' : 'px-3'}`}
              >
                {conValor ? <span className="h-1.5 w-1.5 rounded-full bg-violet-400" aria-hidden /> : null}
                <span>{chip.etiqueta}</span>
                {resumen ? (
                  <span className="font-normal text-violet-200/80 max-w-[9rem] truncate">· {resumen}</span>
                ) : null}
              </button>
              {conValor ? (
                <button
                  type="button"
                  onClick={() => borrarChip(chip.id)}
                  aria-label={`Quitar filtro ${chip.etiqueta}`}
                  className="mr-1 rounded-full p-1 text-violet-200/70 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </span>
          );
        })}
      </div>

      {chipActivo ? (
        <div
          className={`mt-3 grid gap-2 ${chipActivo.campos.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}
        >
          {chipActivo.campos.map((c, i) => (
            <div key={c.campo}>
              <label
                htmlFor={`filtro-canal-${c.campo}`}
                className="text-[10px] font-bold uppercase text-zinc-500"
              >
                {c.etiqueta}
              </label>
              <input
                id={`filtro-canal-${c.campo}`}
                type={c.tipo === 'decimal' ? 'text' : c.tipo}
                inputMode={c.tipo === 'decimal' ? 'decimal' : undefined}
                value={filtros[c.campo] ?? ''}
                onChange={(e) => onCambiar(c.campo, e.target.value)}
                placeholder={c.placeholder}
                autoFocus={i === 0 && c.tipo !== 'date'}
                className={`${inputClass} mt-1`}
              />
            </div>
          ))}
        </div>
      ) : null}

      <p className="mt-3 text-[11px] text-violet-300/90">
        {totalLineas} línea(s) · {totalFacturas} factura(s) con estos filtros
      </p>
    </div>
  );
}
