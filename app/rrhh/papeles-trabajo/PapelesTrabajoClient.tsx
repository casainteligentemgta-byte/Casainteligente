'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';
import ComparacionPaquetePanel from '@/components/rrhh/ComparacionPaquetePanel';

type Fila = {
  empleado_id: string;
  trabajador: string;
  cedula: string;
  semanas: number;
  base_ves: number;
  trabajador_ves: number;
  patronal_ves: number;
  total_ves: number;
};
type Papel = {
  tipo: string;
  mes: string;
  filas: Fila[];
  totales: { base_ves: number; trabajador_ves: number; patronal_ves: number; total_ves: number };
  notas: string[];
  pago: { numero_planilla?: string | null; fecha_pago?: string | null; monto_ves?: number | null; soporte_nombre?: string | null; soporte_enlace?: string | null } | null;
};
type Tipo = { valor: string; etiqueta: string };
type Entidad = { id: string; nombre: string };

const input = 'mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white outline-none focus:border-orange-500';
const bs = (v: number) => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const CON_PAGO = ['seguro_social', 'paro_forzoso', 'faov', 'inces', 'pensiones', 'islr_sueldos'];

function finDeMes(mes: string) {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

export default function PapelesTrabajoClient() {
  const [tipo, setTipo] = useState('seguro_social');
  const [mes, setMes] = useState(new Date().toISOString().slice(0, 7));
  const [entidadId, setEntidadId] = useState('');
  const [papel, setPapel] = useState<Papel | null>(null);
  const [tipos, setTipos] = useState<Tipo[]>([]);
  const [entidades, setEntidades] = useState<Entidad[]>([]);
  const [planilla, setPlanilla] = useState('');
  const [fechaPago, setFechaPago] = useState('');
  const [monto, setMonto] = useState('');
  const [soporte, setSoporte] = useState<File | null>(null);

  const cargar = useCallback(async () => {
    const q = new URLSearchParams({ tipo, mes });
    if (entidadId) q.set('entidad_id', entidadId);
    const res = await fetch(apiUrl('/api/rrhh/papeles-trabajo?' + q.toString()), { credentials: 'include', cache: 'no-store' });
    const j = (await res.json().catch(() => ({}))) as { papel?: Papel; tipos?: Tipo[]; entidades?: Entidad[]; error?: string };
    if (!res.ok) toast.error(j.error ?? 'No se pudo cargar el papel de trabajo.');
    setPapel(j.papel ?? null);
    setTipos(j.tipos ?? []);
    setEntidades(j.entidades ?? []);
    setPlanilla(j.papel?.pago?.numero_planilla ?? '');
    setFechaPago(j.papel?.pago?.fecha_pago ?? '');
    setMonto(j.papel?.pago?.monto_ves != null ? String(j.papel.pago.monto_ves) : '');
  }, [tipo, mes, entidadId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function registrar() {
    const fd = new FormData();
    fd.set('tipo', tipo);
    fd.set('mes', mes);
    if (entidadId) fd.set('entidad_id', entidadId);
    fd.set('numero_planilla', planilla);
    fd.set('fecha_pago', fechaPago);
    fd.set('monto_ves', monto);
    if (soporte) fd.set('soporte', soporte);
    const res = await fetch(apiUrl('/api/rrhh/papeles-trabajo'), { method: 'POST', credentials: 'include', body: fd });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      toast.error(j.error ?? 'No se pudo registrar el pago.');
      return;
    }
    toast.success('Pago del papel de trabajo registrado.');
    setSoporte(null);
    await cargar();
  }

  const ids = (papel?.filas ?? []).map((f) => f.empleado_id);
  const exportQ = new URLSearchParams({ tipo, mes, formato: 'xlsx' });
  if (entidadId) exportQ.set('entidad_id', entidadId);

  return (
    <div className="min-h-screen bg-[#0A0A0F] px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white">Papeles de trabajo</h1>
            <p className="text-sm text-zinc-400">Detalle por trabajador y totales del mes, con el pago y el soporte de la planilla.</p>
          </div>
          <a className="rounded-xl border border-white/15 px-3 py-2 text-sm" href={apiUrl('/api/rrhh/papeles-trabajo?' + exportQ.toString())}>
            Excel
          </a>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs text-zinc-400">
            Papel de trabajo
            <select className={input} value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {tipos.map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.etiqueta}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-zinc-400">
            Mes
            <input type="month" className={input} value={mes} onChange={(e) => setMes(e.target.value)} />
          </label>
          <label className="text-xs text-zinc-400">
            Entidad
            <select className={input} value={entidadId} onChange={(e) => setEntidadId(e.target.value)}>
              <option value="">Todas</option>
              {entidades.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>

        {papel ? (
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.04] text-left text-xs text-zinc-400">
                <tr>
                  <th className="px-3 py-2">Trabajador</th>
                  <th className="px-3 py-2">Cédula</th>
                  <th className="px-3 py-2 text-right">Períodos</th>
                  <th className="px-3 py-2 text-right">Base (Bs.)</th>
                  <th className="px-3 py-2 text-right">Trabajador (Bs.)</th>
                  <th className="px-3 py-2 text-right">Patrono (Bs.)</th>
                  <th className="px-3 py-2 text-right">Total (Bs.)</th>
                </tr>
              </thead>
              <tbody>
                {papel.filas.map((f) => (
                  <tr key={f.empleado_id} className="border-t border-white/5">
                    <td className="px-3 py-2">{f.trabajador}</td>
                    <td className="px-3 py-2 font-mono text-xs">{f.cedula}</td>
                    <td className="px-3 py-2 text-right">{f.semanas}</td>
                    <td className="px-3 py-2 text-right">{bs(f.base_ves)}</td>
                    <td className="px-3 py-2 text-right">{bs(f.trabajador_ves)}</td>
                    <td className="px-3 py-2 text-right">{bs(f.patronal_ves)}</td>
                    <td className="px-3 py-2 text-right">{bs(f.total_ves)}</td>
                  </tr>
                ))}
                <tr className="border-t border-white/10 font-semibold">
                  <td className="px-3 py-2" colSpan={3}>
                    Totales
                  </td>
                  <td className="px-3 py-2 text-right">{bs(papel.totales.base_ves)}</td>
                  <td className="px-3 py-2 text-right">{bs(papel.totales.trabajador_ves)}</td>
                  <td className="px-3 py-2 text-right">{bs(papel.totales.patronal_ves)}</td>
                  <td className="px-3 py-2 text-right">{bs(papel.totales.total_ves)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}
        {papel?.notas?.map((n) => (
          <p key={n} className="text-xs text-zinc-500">
            {n}
          </p>
        ))}

        {CON_PAGO.includes(tipo) ? (
          <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm font-semibold text-[#FFD60A]">Registrar pago</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <label className="text-xs text-zinc-400">
                Número de planilla
                <input className={input} value={planilla} onChange={(e) => setPlanilla(e.target.value)} placeholder="PL-2026-11-0042" />
              </label>
              <label className="text-xs text-zinc-400">
                Fecha de pago
                <input type="date" className={input} value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} />
              </label>
              <label className="text-xs text-zinc-400">
                Monto (Bs.)
                <input className={input} value={monto} onChange={(e) => setMonto(e.target.value)} />
              </label>
            </div>
            <label className="block text-xs text-zinc-400">
              Soporte PDF (hasta 15 MB)
              <input type="file" accept="application/pdf" className="mt-1 block text-sm" onChange={(e) => setSoporte(e.target.files?.[0] ?? null)} />
            </label>
            {papel?.pago?.soporte_enlace ? (
              <a className="text-xs text-sky-300 underline" href={papel.pago.soporte_enlace} target="_blank" rel="noreferrer">
                Ver soporte {papel.pago.soporte_nombre ?? ''}
              </a>
            ) : null}
            <button type="button" onClick={() => void registrar()} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">
              Guardar pago
            </button>
          </section>
        ) : null}

        {ids.length ? (
          <ComparacionPaquetePanel
            empleadoIds={ids}
            fecha={finDeMes(mes)}
            entidadId={entidadId || null}
            titulo="Beneficios acumulados al cierre del mes: paquete y convención / LOTTT"
          />
        ) : null}
      </div>
    </div>
  );
}
