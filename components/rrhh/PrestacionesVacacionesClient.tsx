'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';
import ComparacionPaquetePanel from '@/components/rrhh/ComparacionPaquetePanel';

type Comp = { paquete: { total_usd: number } | null; convencion: { total_usd: number } | null; ley: { total_usd: number } | null; diferencia_usd: number | null } | null;
type FilaP = {
  empleado_id: string;
  trabajador: string;
  cedula: string;
  garantia_dias: number | null;
  garantia_usd: number | null;
  intereses_usd: number | null;
  acumulado_usd: number | null;
  anticipos_usd: number;
  disponible_anticipo_usd: number | null;
  comparacion: Comp;
  aviso: string | null;
};
type FilaV = {
  empleado_id: string;
  trabajador: string;
  cedula: string;
  ganados: number | null;
  programados: number;
  pagados: number;
  pendientes: number | null;
  comparacion: Comp;
  aviso: string | null;
};

const input = 'mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white';
const n = (v: number | null | undefined) => (v == null ? '—' : Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function lado(c: Comp) {
  if (!c) return '—';
  return `Paquete ${n(c.paquete?.total_usd)} · Convención ${n(c.convencion?.total_usd)} · LOTTT ${n(c.ley?.total_usd)} · Dif. ${n(c.diferencia_usd)}`;
}

export default function PrestacionesVacacionesClient({ vista }: { vista: 'prestaciones' | 'vacaciones' }) {
  const [fecha, setFecha] = useState(new Date().toISOString().slice(0, 10));
  const [prest, setPrest] = useState<FilaP[]>([]);
  const [vac, setVac] = useState<FilaV[]>([]);
  const [sel, setSel] = useState('');
  const [monto, setMonto] = useState('');
  const [dias, setDias] = useState('');
  const [estadoVac, setEstadoVac] = useState('programado');

  const cargar = useCallback(async () => {
    const url = vista === 'prestaciones' ? '/api/rrhh/prestaciones?fecha=' : '/api/rrhh/vacaciones?fecha=';
    const res = await fetch(apiUrl(url + fecha), { credentials: 'include', cache: 'no-store' });
    const j = (await res.json().catch(() => ({}))) as { filas?: FilaP[] | FilaV[]; error?: string };
    if (!res.ok) toast.error(j.error ?? 'No se pudo cargar.');
    if (vista === 'prestaciones') setPrest((j.filas as FilaP[]) ?? []);
    else setVac((j.filas as FilaV[]) ?? []);
  }, [fecha, vista]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function anticipo() {
    const res = await fetch(apiUrl('/api/rrhh/prestaciones'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ empleado_id: sel, fecha, monto_usd: monto }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string; asiento?: boolean };
    if (!res.ok) return toast.error(j.error ?? 'No se pudo registrar el anticipo.');
    toast.success(j.asiento ? 'Anticipo registrado con su asiento.' : 'Anticipo registrado.');
    setMonto('');
    await cargar();
  }

  async function movimiento() {
    const res = await fetch(apiUrl('/api/rrhh/vacaciones'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ empleado_id: sel, estado: estadoVac, dias }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return toast.error(j.error ?? 'No se pudo registrar.');
    toast.success('Movimiento de vacaciones registrado.');
    setDias('');
    await cargar();
  }

  const ids = (vista === 'prestaciones' ? prest : vac).map((f) => f.empleado_id);

  return (
    <div className="min-h-screen bg-[#0A0A0F] px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-white">{vista === 'prestaciones' ? 'Prestaciones sociales' : 'Vacaciones'}</h1>
          <p className="text-sm text-zinc-400">
            {vista === 'prestaciones'
              ? 'Garantía trimestral de 15 días más 2 días por año después del primero, hasta 30. Intereses del mes con la tasa BCV si está cargada. Anticipos hasta el 75 %.'
              : 'Días ganados, programados, pagados y pendientes por trabajador.'}
          </p>
        </div>
        <label className="block max-w-xs text-xs text-zinc-400">
          Fecha de corte
          <input type="date" className={input} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>

        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.04] text-left text-xs text-zinc-400">
              {vista === 'prestaciones' ? (
                <tr>
                  <th className="px-3 py-2">Trabajador</th>
                  <th className="px-3 py-2 text-right">Días garantía</th>
                  <th className="px-3 py-2 text-right">Garantía USD</th>
                  <th className="px-3 py-2 text-right">Intereses USD</th>
                  <th className="px-3 py-2 text-right">Anticipos USD</th>
                  <th className="px-3 py-2 text-right">Disponible 75 %</th>
                  <th className="px-3 py-2">Paquete / convención / LOTTT (USD)</th>
                </tr>
              ) : (
                <tr>
                  <th className="px-3 py-2">Trabajador</th>
                  <th className="px-3 py-2 text-right">Ganados</th>
                  <th className="px-3 py-2 text-right">Programados</th>
                  <th className="px-3 py-2 text-right">Pagados</th>
                  <th className="px-3 py-2 text-right">Pendientes</th>
                  <th className="px-3 py-2">Paquete / convención / LOTTT (USD)</th>
                </tr>
              )}
            </thead>
            <tbody>
              {vista === 'prestaciones'
                ? prest.map((f) => (
                    <tr key={f.empleado_id} className="border-t border-white/5">
                      <td className="px-3 py-2">{f.trabajador}</td>
                      <td className="px-3 py-2 text-right">{f.aviso ?? n(f.garantia_dias)}</td>
                      <td className="px-3 py-2 text-right">{n(f.garantia_usd)}</td>
                      <td className="px-3 py-2 text-right">{n(f.intereses_usd)}</td>
                      <td className="px-3 py-2 text-right">{n(f.anticipos_usd)}</td>
                      <td className="px-3 py-2 text-right">{n(f.disponible_anticipo_usd)}</td>
                      <td className="px-3 py-2 text-xs">{lado(f.comparacion)}</td>
                    </tr>
                  ))
                : vac.map((f) => (
                    <tr key={f.empleado_id} className="border-t border-white/5">
                      <td className="px-3 py-2">{f.trabajador}</td>
                      <td className="px-3 py-2 text-right">{f.aviso ?? n(f.ganados)}</td>
                      <td className="px-3 py-2 text-right">{n(f.programados)}</td>
                      <td className="px-3 py-2 text-right">{n(f.pagados)}</td>
                      <td className="px-3 py-2 text-right">{n(f.pendientes)}</td>
                      <td className="px-3 py-2 text-xs">{lado(f.comparacion)}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>

        <section className="grid gap-2 rounded-2xl border border-white/10 p-4 sm:grid-cols-4">
          <select className={input} value={sel} onChange={(e) => setSel(e.target.value)}>
            <option value="">Trabajador</option>
            {(vista === 'prestaciones' ? prest : vac).map((f) => (
              <option key={f.empleado_id} value={f.empleado_id}>{f.trabajador}</option>
            ))}
          </select>
          {vista === 'prestaciones' ? (
            <>
              <input className={input} placeholder="Anticipo USD" value={monto} onChange={(e) => setMonto(e.target.value)} />
              <button type="button" onClick={() => void anticipo()} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">Registrar anticipo</button>
            </>
          ) : (
            <>
              <select className={input} value={estadoVac} onChange={(e) => setEstadoVac(e.target.value)}>
                <option value="programado">Programado</option>
                <option value="pagado">Pagado</option>
              </select>
              <input className={input} placeholder="Días" value={dias} onChange={(e) => setDias(e.target.value)} />
              <button type="button" onClick={() => void movimiento()} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">Registrar días</button>
            </>
          )}
        </section>

        {ids.length ? <ComparacionPaquetePanel empleadoIds={ids} fecha={fecha} titulo="Paquete y convención / LOTTT lado a lado" /> : null}
      </div>
    </div>
  );
}
