'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { Beneficios, LineaBeneficio, Moneda } from '@/lib/rrhh/beneficiosConfianza';

type Entidad = { id: string; nombre: string };
type Vista = {
  neto_ves: number; neto_usd: number | null; beneficios_salarial_ves: number; beneficios_no_salarial_ves: number;
  provision?: { prestaciones_ves: number; utilidades_ves: number; vacaciones_bono_ves: number };
  provision_total_ves: number; costo_empresa_ves: number; costo_empresa_usd: number | null;
};
type Fila = {
  empleado_id: string; nombre: string; cedula: string; cargo: string; entidad_id?: string | null; entidad_nombre: string | null; modalidad: string | null;
  vistas?: { convencion: Vista; paquete: Vista; diferencia_costo_ves: number };
  salario_semanal_tabulador_ves: number; base_neto_ves: number;
  beneficios: Array<{ codigo: string; concepto: string; ves: number; salarial: boolean }>;
  beneficios_salarial_ves: number; beneficios_no_salarial_ves: number; deducciones_beneficios_ves: number;
  neto_ves: number; neto_usd: number | null;
  beneficios_trabajador: Beneficios; beneficios_entidad: Beneficios;
};

const card = 'rounded-2xl border border-white/10 bg-zinc-900/60 p-4';
const inp = 'mt-1 block w-full min-h-[2.25rem] rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-sm text-zinc-100';
const btn = 'inline-flex min-h-[2.25rem] items-center justify-center rounded-lg px-3 text-xs font-bold';
const fmt = (n: number | null | undefined) => (n == null ? '—' : Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function EditorBeneficios({ valor, onGuardar, titulo }: { valor: Beneficios; onGuardar: (b: Beneficios) => Promise<void>; titulo: string }) {
  const [b, setB] = useState<Beneficios>(valor);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setB(valor), [valor]);
  const monto = (k: 'bono_fijo_semanal' | 'cestaticket_adicional', label: string) => {
    const v = b[k] ?? { monto: null, moneda: 'VES' as Moneda, salarial: false };
    return (
      <div className="grid grid-cols-[1fr_5rem_auto] items-end gap-2">
        <label className="text-xs text-zinc-400">{label}
          <input type="number" className={inp} value={v.monto ?? ''} onChange={(e) => setB({ ...b, [k]: { ...v, monto: e.target.value === '' ? null : Number(e.target.value) } })} />
        </label>
        <label className="text-xs text-zinc-400">Moneda
          <select className={inp} value={v.moneda} onChange={(e) => setB({ ...b, [k]: { ...v, moneda: e.target.value as Moneda } })}><option>VES</option><option>USD</option></select>
        </label>
        <label className="flex items-center gap-1 pb-2 text-xs text-zinc-300"><input type="checkbox" checked={v.salarial} onChange={(e) => setB({ ...b, [k]: { ...v, salarial: e.target.checked } })} />Salarial</label>
      </div>
    );
  };
  const pt = b.porcentaje_tabulador ?? { porcentaje: null, salarial: true };
  const lineas = b.lineas ?? [];
  const setLinea = (i: number, cambio: Partial<LineaBeneficio>) => setB({ ...b, lineas: lineas.map((l, j) => (j === i ? { ...l, ...cambio } : l)) });
  return (
    <div className="mt-2 space-y-2 rounded-xl border border-white/10 p-3">
      <p className="text-sm font-semibold">{titulo}</p>
      {monto('bono_fijo_semanal', 'Bono fijo semanal')}
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <label className="text-xs text-zinc-400">Porcentaje sobre salario tabulador (%)
          <input type="number" className={inp} value={pt.porcentaje ?? ''} onChange={(e) => setB({ ...b, porcentaje_tabulador: { ...pt, porcentaje: e.target.value === '' ? null : Number(e.target.value) } })} />
        </label>
        <label className="flex items-center gap-1 pb-2 text-xs text-zinc-300"><input type="checkbox" checked={pt.salarial} onChange={(e) => setB({ ...b, porcentaje_tabulador: { ...pt, salarial: e.target.checked } })} />Salarial</label>
      </div>
      {monto('cestaticket_adicional', 'Cestaticket adicional (semanal)')}
      <p className="text-xs font-semibold text-zinc-400">Otros conceptos</p>
      {lineas.map((l, i) => (
        <div key={i} className="grid grid-cols-[1fr_6rem_5rem_auto_auto] items-end gap-2">
          <input className={inp} placeholder="Concepto" value={l.concepto} onChange={(e) => setLinea(i, { concepto: e.target.value })} />
          <input type="number" className={inp} placeholder="Monto" value={l.monto || ''} onChange={(e) => setLinea(i, { monto: Number(e.target.value) })} />
          <select className={inp} value={l.moneda} onChange={(e) => setLinea(i, { moneda: e.target.value as Moneda })}><option>VES</option><option>USD</option></select>
          <label className="flex items-center gap-1 pb-2 text-xs text-zinc-300"><input type="checkbox" checked={l.salarial} onChange={(e) => setLinea(i, { salarial: e.target.checked })} />Salarial</label>
          <button type="button" className="pb-2 text-xs text-rose-300" onClick={() => setB({ ...b, lineas: lineas.filter((_, j) => j !== i) })}>Quitar</button>
        </div>
      ))}
      <button type="button" className={btn + ' border border-white/10 text-zinc-200'} onClick={() => setB({ ...b, lineas: [...lineas, { concepto: '', monto: 0, moneda: 'VES', salarial: false }] })}>+ Concepto</button>
      <div className="flex items-center gap-2">
        <button type="button" className={btn + ' bg-sky-600 text-white'} onClick={async () => { await onGuardar(b); setMsg('Guardado.'); }}>Guardar beneficios</button>
        {msg ? <span className="text-xs text-emerald-300">{msg}</span> : null}
      </div>
      <p className="text-xs text-zinc-500">Salarial: cuenta para prestaciones y deducciones. Sin marcar: se suma al pago sin deducciones.</p>
    </div>
  );
}

export default function NominaConfianzaClient() {
  const [entidades, setEntidades] = useState<Entidad[]>([]);
  const sp = useSearchParams();
  const [entidad, setEntidad] = useState(sp.get('entidad_id') ?? '');
  const [filas, setFilas] = useState<Fila[]>([]);
  const [benEnt, setBenEnt] = useState<Beneficios>({});
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [verEnt, setVerEnt] = useState(false);

  const cargar = useCallback(async () => {
    const r = await fetch('/api/rrhh/nomina-confianza' + (entidad ? '?entidad_id=' + entidad : ''), { cache: 'no-store' });
    const j = await r.json();
    setEntidades(j.entidades ?? []);
    setFilas(j.filas ?? []);
    setBenEnt(j.beneficios_entidad ?? {});
    setNota(j.nota ?? '');
    setError(j.error ? [j.error, j.hint].filter(Boolean).join(' — ') : null);
  }, [entidad]);
  useEffect(() => { void cargar(); }, [cargar]);

  const guardar = async (ambito: 'entidad' | 'trabajador', id: string, beneficios: Beneficios) => {
    const r = await fetch('/api/rrhh/nomina-confianza', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ambito, id, beneficios }) });
    const j = await r.json();
    if (!r.ok) setError([j.error, j.hint].filter(Boolean).join(' — '));
    await cargar();
  };

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-28 text-zinc-100">
      <div className="mx-auto max-w-5xl px-4 pt-6">
        <Link href="/rrhh/nomina-oficina" className="mb-3 inline-flex text-xs font-semibold text-sky-300">← Nómina de oficina</Link>
        <h1 className="text-2xl font-bold">Nómina de la entidad: obreros de confianza</h1>
        <p className="mt-1 text-sm text-zinc-400">Obreros de confianza aprobados desde postulaciones. No aparecen en la nómina semanal de la obra.</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-xs text-zinc-400">Entidad
            <select className={inp} value={entidad} onChange={(e) => setEntidad(e.target.value)}>
              <option value="">Todas</option>
              {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          </label>
          <Link href={'/rrhh/beneficios-confianza' + (entidad ? '?entidad_id=' + entidad : '')} className={btn + ' bg-sky-600 text-white'}>Beneficios obrero de confianza</Link>
        {entidad ? <button type="button" className={btn + ' border border-white/10 text-zinc-200'} onClick={() => setVerEnt(!verEnt)}>{verEnt ? 'Ocultar beneficios anteriores' : 'Beneficios anteriores (formato simple)'}</button> : null}
        </div>
        {entidad && verEnt ? <EditorBeneficios titulo="Beneficios por defecto de la entidad" valor={benEnt} onGuardar={(b) => guardar('entidad', entidad, b)} /> : null}
        {error ? <p className="mt-3 rounded-xl border border-rose-400/30 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p> : null}
        {nota ? <p className="mt-3 text-xs text-zinc-500">{nota}</p> : null}
        <div className="mt-3 space-y-2">
          {filas.length === 0 ? <p className="text-sm text-zinc-500">No hay obreros de confianza en esta nómina.</p> : null}
          {filas.map((f) => (
            <div key={f.empleado_id} className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{f.nombre}</p>
                  <p className="text-xs text-zinc-400">{f.cedula} · {f.cargo}{f.entidad_nombre ? ' · ' + f.entidad_nombre : ''}{f.modalidad ? ' · ' + f.modalidad : ''}</p>
                </div>
                <p className="text-lg font-bold">Neto: {fmt(f.neto_ves)} Bs{f.neto_usd != null ? ' · ' + fmt(f.neto_usd) + ' USD' : ''}</p>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 text-xs text-zinc-300 sm:grid-cols-4">
                <span>Tabulador semanal: {fmt(f.salario_semanal_tabulador_ves)}</span>
                <span>Neto base: {fmt(f.base_neto_ves)}</span>
                <span>Beneficios salariales: {fmt(f.beneficios_salarial_ves)}</span>
                <span>Beneficios no salariales: {fmt(f.beneficios_no_salarial_ves)}</span>
              </div>
              {f.vistas ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <div className={'rounded-xl border p-2 text-xs ' + (f.modalidad === 'convencion' ? 'border-sky-400/40 bg-sky-500/10' : 'border-white/10')}>
                    <p className="font-semibold">Convención{f.modalidad === 'convencion' ? ' · modalidad del trabajador' : ''}</p>
                    <p>Neto semanal: {fmt(f.vistas.convencion.neto_ves)} Bs</p>
                    <p>Beneficios: {fmt(f.vistas.convencion.beneficios_salarial_ves + f.vistas.convencion.beneficios_no_salarial_ves)} Bs (salariales {fmt(f.vistas.convencion.beneficios_salarial_ves)})</p>
                    <p>Provisión semanal prestaciones: {fmt(f.vistas.convencion.provision?.prestaciones_ves)}</p>
                    <p>Provisión semanal utilidades: {fmt(f.vistas.convencion.provision?.utilidades_ves)}</p>
                    <p>Provisión semanal vacaciones y bono: {fmt(f.vistas.convencion.provision?.vacaciones_bono_ves)}</p>
                    <p className="font-semibold">Costo empresa: {fmt(f.vistas.convencion.costo_empresa_ves)} Bs{f.vistas.convencion.costo_empresa_usd != null ? ' · ' + fmt(f.vistas.convencion.costo_empresa_usd) + ' USD' : ''}</p>
                  </div>
                  <div className={'rounded-xl border p-2 text-xs ' + (f.modalidad !== 'convencion' ? 'border-sky-400/40 bg-sky-500/10' : 'border-white/10')}>
                    <p className="font-semibold">Paquete{f.modalidad !== 'convencion' ? ' · modalidad del trabajador' : ''}</p>
                    <p>Neto semanal: {fmt(f.vistas.paquete.neto_ves)} Bs</p>
                    <p>Beneficios: {fmt(f.vistas.paquete.beneficios_salarial_ves + f.vistas.paquete.beneficios_no_salarial_ves)} Bs</p>
                    <p>Provisión semanal del paquete (todo incluido): {fmt(f.vistas.paquete.provision_total_ves)}</p>
                    <p className="font-semibold">Costo empresa: {fmt(f.vistas.paquete.costo_empresa_ves)} Bs{f.vistas.paquete.costo_empresa_usd != null ? ' · ' + fmt(f.vistas.paquete.costo_empresa_usd) + ' USD' : ''}</p>
                    <p className="mt-1 text-zinc-400">Diferencia de costo convención − paquete: {fmt(f.vistas.diferencia_costo_ves)} Bs</p>
                  </div>
                </div>
              ) : null}
              {f.beneficios.length ? (
                <ul className="mt-1 text-xs text-zinc-400">
                  {f.beneficios.map((l, i) => <li key={i}>{l.concepto}: {fmt(l.ves)} Bs ({l.salarial ? 'salarial' : 'no salarial'})</li>)}
                  {f.deducciones_beneficios_ves ? <li>Deducciones sobre beneficios salariales: −{fmt(f.deducciones_beneficios_ves)} Bs</li> : null}
                </ul>
              ) : null}
              <button type="button" className={btn + ' mt-2 border border-white/10 text-zinc-200'} onClick={() => setAbierto(abierto === f.empleado_id ? null : f.empleado_id)}>{abierto === f.empleado_id ? 'Cerrar beneficios' : 'Beneficios del trabajador'}</button>
              {abierto === f.empleado_id ? <EditorBeneficios titulo="Beneficios de este trabajador (vacío = usa los de la entidad)" valor={f.beneficios_trabajador} onGuardar={(b) => guardar('trabajador', f.empleado_id, b)} /> : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
