'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiUrl } from '@/lib/http/apiUrl';

const MOTIVO: Record<string, string> = {
  renuncia: 'Renuncia',
  despido_justificado: 'Despido justificado',
  despido_injustificado: 'Despido injustificado',
  fin_obra: 'Fin de obra',
  mutuo_acuerdo: 'Mutuo acuerdo',
};

/** Ficha del obrero (Etapa 6): salario pactado sobre el tabulador y acceso al egreso / liquidación final. */
export default function EgresoFichaTrabajador({ empleadoId }: { empleadoId: string }) {
  const [salario, setSalario] = useState<{
    nivel: number | null;
    salarioDiarioVes: number | null;
    salarioDiarioUsd: number | null;
    origen: string;
  } | null>(null);
  const [override, setOverride] = useState('');
  const [egreso, setEgreso] = useState<{ id: string; fecha_egreso: string; motivo: string; estado: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function cargar() {
    try {
      const r = await fetch(apiUrl('/api/rrhh/tabulador/trabajador/' + empleadoId), { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        setSalario(j.salario);
        setOverride(j.overrideDiarioVes != null ? String(j.overrideDiarioVes) : '');
      }
    } catch {
      /* opcional */
    }
    try {
      const r = await fetch(apiUrl('/api/rrhh/egresos/empleado/' + empleadoId), { cache: 'no-store' });
      if (r.ok) setEgreso((await r.json()).egreso ?? null);
    } catch {
      /* opcional */
    }
  }
  useEffect(() => {
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empleadoId]);

  async function guardar() {
    setMsg(null);
    const r = await fetch(apiUrl('/api/rrhh/tabulador/trabajador/' + empleadoId), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ salario_diario_tabulador_ves: override.trim() === '' ? null : Number(override.replace(',', '.')) }),
    });
    const j = await r.json();
    setMsg(r.ok ? 'Guardado.' : j.error ?? 'No se pudo guardar');
    if (r.ok) await cargar();
  }

  return (
    <section className="mb-3 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-800">
      <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Salario del tabulador y egreso</p>
      {salario?.salarioDiarioVes != null ? (
        <p className="mt-1 text-sm">
          {salario.nivel ? 'Nivel ' + salario.nivel + ' · ' : ''}Bs.{' '}
          {Number(salario.salarioDiarioVes).toLocaleString('es-VE', { minimumFractionDigits: 2 })}/día
          {salario.salarioDiarioUsd != null ? ' · ≈ USD ' + Number(salario.salarioDiarioUsd).toFixed(4) : ''}
          {salario.origen === 'override_trabajador' ? ' · pactado' : ' · tabulador del cargo'}
        </p>
      ) : (
        <p className="mt-1 text-xs text-zinc-500">Sin cargo del tabulador asignado.</p>
      )}
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="text-xs text-zinc-600">
          Salario diario pactado (Bs.), vacío = tabulador
          <input
            className="mt-1 block w-48 rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"
            value={override}
            onChange={(e) => setOverride(e.target.value)}
          />
        </label>
        <button type="button" onClick={() => void guardar()} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
          Guardar
        </button>
        {msg ? <span className="text-xs text-zinc-500">{msg}</span> : null}
      </div>
      <div className="mt-3 text-xs">
        {egreso ? (
          <Link href={'/rrhh/egresos/' + egreso.id} className="font-semibold text-emerald-700 underline">
            Egreso del {egreso.fecha_egreso} · {MOTIVO[egreso.motivo] ?? egreso.motivo} · ver liquidación final
          </Link>
        ) : (
          <Link href="/rrhh/egresos" className="font-semibold text-emerald-700 underline">
            Registrar egreso y liquidación final
          </Link>
        )}
      </div>
    </section>
  );
}
