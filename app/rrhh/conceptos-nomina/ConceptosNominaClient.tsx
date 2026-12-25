'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';

type Concepto = { codigo: string; nombre: string; tipo: string; sistema?: boolean; salarial?: boolean; entidad_id?: string | null };
type Entidad = { id: string; nombre: string };

const input = 'mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white outline-none focus:border-orange-500';
const tipoTxt = (t: string) => (t === 'asignacion' ? 'Asignación' : t === 'deduccion' ? 'Deducción' : 'Aporte patronal');

export default function ConceptosNominaClient() {
  const [sistema, setSistema] = useState<Concepto[]>([]);
  const [propios, setPropios] = useState<Concepto[]>([]);
  const [entidades, setEntidades] = useState<Entidad[]>([]);
  const [pendiente, setPendiente] = useState(false);
  const [form, setForm] = useState({ codigo: '', nombre: '', tipo: 'asignacion', salarial: true, entidad_id: '' });

  const cargar = useCallback(async () => {
    const res = await fetch(apiUrl('/api/rrhh/conceptos-nomina'), { credentials: 'include', cache: 'no-store' });
    const j = (await res.json().catch(() => ({}))) as { sistema?: Concepto[]; propios?: Concepto[]; entidades?: Entidad[]; migracion_pendiente?: boolean; error?: string };
    if (!res.ok) toast.error(j.error ?? 'No se pudieron cargar los conceptos.');
    setSistema(j.sistema ?? []);
    setPropios(j.propios ?? []);
    setEntidades(j.entidades ?? []);
    setPendiente(Boolean(j.migracion_pendiente));
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function guardar() {
    const res = await fetch(apiUrl('/api/rrhh/conceptos-nomina'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, entidad_id: form.entidad_id || null }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      toast.error(j.error ?? 'No se pudo guardar el concepto.');
      return;
    }
    toast.success('Concepto guardado.');
    setForm({ ...form, codigo: '', nombre: '' });
    await cargar();
  }

  return (
    <div className="min-h-screen bg-[#0A0A0F] px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Conceptos de nómina</h1>
          <p className="text-sm text-zinc-400">Códigos del sistema y conceptos propios de cada entidad, por ejemplo BONOTR (bono de transporte).</p>
        </div>
        {pendiente ? <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-sm text-amber-200">Falta aplicar la migración 464 para guardar conceptos propios.</div> : null}
        <section className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.04] text-left text-xs text-zinc-400">
              <tr>
                <th className="px-3 py-2">Código</th>
                <th className="px-3 py-2">Concepto</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Origen</th>
              </tr>
            </thead>
            <tbody>
              {sistema.map((c) => (
                <tr key={c.codigo} className="border-t border-white/5">
                  <td className="px-3 py-2 font-mono">{c.codigo}</td>
                  <td className="px-3 py-2">{c.nombre}</td>
                  <td className="px-3 py-2">{tipoTxt(c.tipo)}</td>
                  <td className="px-3 py-2 text-zinc-500">Sistema</td>
                </tr>
              ))}
              {propios.map((c) => (
                <tr key={(c.entidad_id ?? '') + c.codigo} className="border-t border-white/5">
                  <td className="px-3 py-2 font-mono">{c.codigo}</td>
                  <td className="px-3 py-2">{c.nombre}</td>
                  <td className="px-3 py-2">{tipoTxt(c.tipo)}</td>
                  <td className="px-3 py-2 text-zinc-500">Propio{c.salarial === false ? ' · no salarial' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-sm font-semibold text-[#FFD60A]">Nuevo concepto propio</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">
              Código
              <input className={input} value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} placeholder="BONOTR" />
            </label>
            <label className="text-xs text-zinc-400">
              Nombre
              <input className={input} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Bono de transporte" />
            </label>
            <label className="text-xs text-zinc-400">
              Tipo
              <select className={input} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                <option value="asignacion">Asignación</option>
                <option value="deduccion">Deducción</option>
                <option value="patronal">Aporte patronal</option>
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              Entidad
              <select className={input} value={form.entidad_id} onChange={(e) => setForm({ ...form, entidad_id: e.target.value })}>
                <option value="">Todas</option>
                {entidades.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" checked={form.salarial} onChange={(e) => setForm({ ...form, salarial: e.target.checked })} />
            Es salarial
          </label>
          <button type="button" onClick={() => void guardar()} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">
            Guardar concepto
          </button>
          <p className="text-xs text-zinc-500">Los conceptos propios quedan en el catálogo. Todavía no se cargan solos en el cálculo de la nómina; las novedades y horas extra existentes siguen siendo la vía para registrarlos en un período.</p>
        </section>
      </div>
    </div>
  );
}
