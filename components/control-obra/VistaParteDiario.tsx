'use client';

import { useState } from 'react';
import { fechaCivilCaracas, formatUsd } from '@/lib/control-obra/calcularAvance';
import type { EstadoParteDiario, ParteDiario } from '@/lib/control-obra/tipos';

type Props = {
  readOnly?: boolean;
  obraId: string;
  parteHoy: ParteDiario | null;
  brutoHoy: number;
  netoHoy: number;
  onGuardar?: (parte: Omit<ParteDiario, 'id'> & { id?: string }) => Promise<void>;
};

const ESTADOS: { id: EstadoParteDiario; label: string }[] = [
  { id: 'borrador', label: 'Borrador' },
  { id: 'enviado', label: 'Enviado' },
  { id: 'aprobado', label: 'Aprobado' },
];

export default function VistaParteDiario({ readOnly, obraId, parteHoy, brutoHoy, netoHoy, onGuardar }: Props) {
  const fecha = parteHoy?.fecha || fechaCivilCaracas();
  const [resumen, setResumen] = useState(parteHoy?.resumen_tecnico ?? '');
  const [incidencias, setIncidencias] = useState(parteHoy?.incidencias ?? '');
  const [estado, setEstado] = useState<EstadoParteDiario>(parteHoy?.estado ?? 'borrador');
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  return (
    <section className="rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3">
      <h2 className="text-sm font-semibold">Parte diario · {fecha}</h2>
      <p className="mt-1 text-[12px] text-[var(--label-secondary)]">
        Bruto {formatUsd(brutoHoy)} · Neto {formatUsd(netoHoy)}
      </p>
      <div className="mt-2 flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]">
        {ESTADOS.map((e) => (
          <button
            key={e.id}
            type="button"
            disabled={readOnly}
            onClick={() => setEstado(e.id)}
            className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-medium ${
              estado === e.id
                ? 'bg-[var(--ios-blue)] text-white'
                : 'bg-[var(--bg-tertiary)] text-[var(--label-secondary)]'
            }`}
          >
            {e.label}
          </button>
        ))}
      </div>
      <textarea
        value={resumen}
        onChange={(e) => setResumen(e.target.value)}
        readOnly={readOnly}
        rows={4}
        placeholder="Resumen técnico del día"
        className="mt-3 w-full min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 py-2 text-[13px] outline-none"
      />
      <textarea
        value={incidencias}
        onChange={(e) => setIncidencias(e.target.value)}
        readOnly={readOnly}
        rows={3}
        placeholder="Incidencias (opcional)"
        className="mt-2 w-full min-w-0 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 py-2 text-[13px] outline-none"
      />
      {readOnly ? null : (
        <button
          type="button"
          disabled={guardando || !onGuardar}
          onClick={() => {
            if (!onGuardar) return;
            setGuardando(true);
            void onGuardar({
              id: parteHoy?.id,
              obra_id: obraId,
              fecha,
              resumen_tecnico: resumen,
              incidencias,
              estado,
            })
              .then(() => setAviso('Parte guardado.'))
              .catch((err: unknown) => setAviso(err instanceof Error ? err.message : 'No se pudo guardar.'))
              .finally(() => setGuardando(false));
          }}
          className="mt-3 h-10 w-full rounded-xl bg-[var(--ios-blue)] text-[13px] font-semibold text-white disabled:opacity-60"
        >
          {guardando ? 'Guardando…' : 'Guardar parte'}
        </button>
      )}
      {aviso ? <p className="mt-2 text-[11px] text-[var(--ios-teal)]">{aviso}</p> : null}
    </section>
  );
}
