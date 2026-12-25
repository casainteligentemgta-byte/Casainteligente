'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';

type Trab = { id: string; nombre_completo: string | null };
type Calc = {
  concepto: string;
  trabajador: string;
  modalidad: string;
  monto_usd: number;
  monto_ves: number;
  comparacion: { paquete: { total_usd: number } | null; convencion: { total_usd: number } | null; ley: { total_usd: number } | null; diferencia_usd: number | null };
};

const input = 'mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white';
const n = (v: number | null | undefined) => (v == null ? '—' : Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export default function NominasEspecialesClient() {
  const [trabajadores, setTrabajadores] = useState<Trab[]>([]);
  const [tipo, setTipo] = useState('vacaciones');
  const [empleado, setEmpleado] = useState('');
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [pct, setPct] = useState('50');
  const [calc, setCalc] = useState<Calc | null>(null);

  useEffect(() => {
    void fetch(apiUrl('/api/rrhh/nominas-especiales'), { credentials: 'include' })
      .then((r) => r.json())
      .then((j: { trabajadores?: Trab[] }) => setTrabajadores(j.trabajadores ?? []))
      .catch(() => undefined);
  }, []);

  async function calcular(guardar: boolean) {
    const res = await fetch(apiUrl('/api/rrhh/nominas-especiales'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo, empleado_id: empleado, fecha, porcentaje_anticipo: pct, guardar }),
    });
    const j = (await res.json().catch(() => ({}))) as { calculo?: Calc; error?: string };
    if (!res.ok) return toast.error(j.error ?? 'No se pudo calcular.');
    setCalc(j.calculo ?? null);
    if (guardar) toast.success('Nómina guardada en borrador.');
  }

  return (
    <div className="min-h-screen bg-[#0A0A0F] px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-4xl space-y-4">
        <h1 className="text-2xl font-bold text-white">Nóminas especiales</h1>
        <p className="text-sm text-zinc-400">Vacaciones, anticipo de utilidades, utilidades y liquidación, con el motor de liquidaciones. Siempre se muestra el paquete al lado de convención y LOTTT.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-zinc-400">
            Tipo de nómina
            <select className={input} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="vacaciones">Vacaciones</option>
              <option value="anticipo_utilidades">Anticipo de utilidades</option>
              <option value="utilidades">Utilidades</option>
              <option value="liquidacion">Liquidación</option>
            </select>
          </label>
          <label className="text-xs text-zinc-400">
            Trabajador
            <select className={input} value={empleado} onChange={(e) => setEmpleado(e.target.value)}>
              <option value="">Selecciona</option>
              {trabajadores.map((t) => (
                <option key={t.id} value={t.id}>{t.nombre_completo ?? t.id}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-zinc-400">
            Fecha
            <input type="date" className={input} value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>
          {tipo === 'anticipo_utilidades' ? (
            <label className="text-xs text-zinc-400">
              Porcentaje del anticipo
              <input className={input} value={pct} onChange={(e) => setPct(e.target.value)} />
            </label>
          ) : null}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void calcular(false)} className="rounded-xl border border-white/15 px-4 py-2 text-sm">Calcular</button>
          <button type="button" onClick={() => void calcular(true)} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">Calcular y guardar</button>
        </div>
        {calc ? (
          <section className="space-y-2 rounded-2xl border border-white/10 p-4">
            <p className="font-semibold text-white">{calc.concepto} · {calc.trabajador}</p>
            <p>Monto según la modalidad de la ficha ({calc.modalidad}): USD {n(calc.monto_usd)} · Bs. {n(calc.monto_ves)}</p>
            <p className="text-sm text-amber-200">
              Paquete USD {n(calc.comparacion?.paquete?.total_usd)} · Convención USD {n(calc.comparacion?.convencion?.total_usd)} · LOTTT USD {n(calc.comparacion?.ley?.total_usd)} · Diferencia USD {n(calc.comparacion?.diferencia_usd)}
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
