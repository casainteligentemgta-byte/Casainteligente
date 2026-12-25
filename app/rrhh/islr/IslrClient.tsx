'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';
import ComparacionPaquetePanel from '@/components/rrhh/ComparacionPaquetePanel';

type Trabajador = { id: string; nombre_completo: string | null; cedula: string | null; documento: string | null; entidad_id: string | null };
type Ari = {
  empleado_id: string;
  anio: number;
  remuneracion_anual_estimada_ves: number | null;
  tipo_desgravamen: 'unica' | 'detallado';
  desgravamen_detallado_ves: number | null;
  cargas_familiares: number;
  porcentaje_retencion: number | null;
  porcentaje_manual: boolean;
};
type Param = {
  id: string;
  vigente_desde: string;
  unidad_tributaria_ves: number | null;
  ut_modo?: 'fijo' | 'tasa_bcv_moneda_mayor';
  ut_fija_ves?: number | null;
  ut_tasa_bcv_moneda_mayor_ves?: number | null;
  deduccion_unica_ut: number;
  tarifa: Array<{ hasta_ut: number | null; porcentaje: number; sustraendo_ut: number }>;
};

const input = 'mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white outline-none focus:border-orange-500';
const label = 'block text-[10px] font-bold uppercase tracking-wide text-zinc-500';

function pct(v: number | null | undefined) {
  return v == null ? '—' : `${v.toLocaleString('es-VE', { maximumFractionDigits: 4 })} %`;
}

export default function IslrClient() {
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [trabajadores, setTrabajadores] = useState<Trabajador[]>([]);
  const [aris, setAris] = useState<Ari[]>([]);
  const [params, setParams] = useState<Param[]>([]);
  const [pendiente, setPendiente] = useState(false);
  const [buscar, setBuscar] = useState('');
  const [sel, setSel] = useState<Trabajador | null>(null);
  const [form, setForm] = useState({ rem: '', tipo: 'unica', det: '', cargas: '0', manual: false, pct: '' });
  const [pForm, setPForm] = useState({ vigente_desde: `${new Date().getFullYear()}-01-01`, ut: '', deduccion: '774', modo: 'fijo', tasa: '' });
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    const res = await fetch(apiUrl(`/api/rrhh/islr?anio=${anio}`), { credentials: 'include', cache: 'no-store' });
    const j = (await res.json().catch(() => ({}))) as {
      trabajadores?: Trabajador[];
      aris?: Ari[];
      parametros?: Param[];
      migracion_pendiente?: boolean;
      error?: string;
    };
    if (!res.ok) toast.error(j.error ?? 'No se pudo cargar ISLR.');
    setTrabajadores(j.trabajadores ?? []);
    setAris(j.aris ?? []);
    setParams(j.parametros ?? []);
    setPendiente(Boolean(j.migracion_pendiente));
    setCargando(false);
  }, [anio]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const ariDe = useMemo(() => new Map(aris.map((a) => [a.empleado_id, a])), [aris]);
  const lista = trabajadores.filter((t) => {
    const q = buscar.trim().toLowerCase();
    if (!q) return true;
    return `${t.nombre_completo ?? ''} ${t.cedula ?? ''} ${t.documento ?? ''}`.toLowerCase().includes(q);
  });
  const utVigente = params.find((p) => p.unidad_tributaria_ves != null)?.unidad_tributaria_ves ?? null;

  function abrir(t: Trabajador) {
    const a = ariDe.get(t.id);
    setSel(t);
    setForm({
      rem: a?.remuneracion_anual_estimada_ves != null ? String(a.remuneracion_anual_estimada_ves) : '',
      tipo: a?.tipo_desgravamen ?? 'unica',
      det: a?.desgravamen_detallado_ves != null ? String(a.desgravamen_detallado_ves) : '',
      cargas: String(a?.cargas_familiares ?? 0),
      manual: Boolean(a?.porcentaje_manual),
      pct: a?.porcentaje_retencion != null ? String(a.porcentaje_retencion) : '',
    });
  }

  async function guardarAri() {
    if (!sel) return;
    const res = await fetch(apiUrl('/api/rrhh/islr'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: 'ari',
        empleado_id: sel.id,
        anio,
        remuneracion_anual_estimada_ves: form.rem,
        tipo_desgravamen: form.tipo,
        desgravamen_detallado_ves: form.det,
        cargas_familiares: form.cargas,
        porcentaje_manual: form.manual,
        porcentaje_retencion: form.pct,
      }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string; hint?: string; calculo?: { motivo?: string; porcentaje?: number } };
    if (!res.ok) {
      toast.error([j.error, j.hint].filter(Boolean).join(' '));
      return;
    }
    if (j.calculo?.motivo) toast.message(j.calculo.motivo);
    toast.success('AR-I guardado.');
    setSel(null);
    await cargar();
  }

  async function guardarParams() {
    const res = await fetch(apiUrl('/api/rrhh/islr'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: 'parametros',
        vigente_desde: pForm.vigente_desde,
        unidad_tributaria_ves: pForm.ut,
        ut_modo: pForm.modo,
        ut_tasa_bcv_moneda_mayor_ves: pForm.tasa,
        deduccion_unica_ut: pForm.deduccion,
      }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string; hint?: string };
    if (!res.ok) {
      toast.error([j.error, j.hint].filter(Boolean).join(' '));
      return;
    }
    toast.success('Parámetros ISLR guardados.');
    await cargar();
  }

  return (
    <div className="min-h-screen bg-[#0A0A0F] px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white">ISLR de sueldos</h1>
            <p className="text-sm text-zinc-400">Formulario AR-I por trabajador, porcentaje de retención y comprobante anual AR-C.</p>
          </div>
          <label className="text-xs text-zinc-400">
            Año
            <input type="number" className={input} value={anio} onChange={(e) => setAnio(Number(e.target.value) || anio)} />
          </label>
        </div>

        {pendiente ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-sm text-amber-200">
            Falta aplicar la migración 462 para guardar los datos de ISLR.
          </div>
        ) : null}

        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-sm font-semibold text-[#FFD60A]">Unidad tributaria y tarifa N° 1</p>
          <p className="text-xs text-zinc-400">
            {utVigente != null
              ? `Unidad tributaria vigente: Bs. ${utVigente.toLocaleString('es-VE')}`
              : 'La unidad tributaria no está definida. Mientras no se indique, la nómina no retiene ISLR.'}
          <p className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
            La reforma del Código Orgánico Tributario aprobada el 21/12/2026 está pendiente de publicación en la Gaceta Oficial y se espera que rija desde el 31/12/2026. Podría cambiar la unidad tributaria. Cuando se publique, agrega una nueva vigencia con su fecha.
          </p>
          <p className="text-xs text-zinc-500">
            Para el ISLR anual se usa la UT vigente al cierre del ejercicio (31 de diciembre). Para los demás períodos, la UT vigente al inicio del período.
          </p>
          </p>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className={label}>
              Vigente desde
              <input type="date" className={input} value={pForm.vigente_desde} onChange={(e) => setPForm({ ...pForm, vigente_desde: e.target.value })} />
            </label>
            <label className={label}>
              Modo de la UT
              <select className={input} value={pForm.modo} onChange={(e) => setPForm({ ...pForm, modo: e.target.value })}>
                <option value="fijo">Fijo (valor en Bs.)</option>
                <option value="tasa_bcv_moneda_mayor">Tasa BCV de la moneda de mayor valor</option>
              </select>
            </label>
            <label className={label}>
              Unidad tributaria fija (Bs.)
              <input className={input} inputMode="decimal" value={pForm.ut} onChange={(e) => setPForm({ ...pForm, ut: e.target.value })} placeholder="43" />
            </label>
            {pForm.modo === 'tasa_bcv_moneda_mayor' ? (
              <label className={label}>
                Tasa BCV del euro (Bs. por EUR)
                <input className={input} inputMode="decimal" value={pForm.tasa} onChange={(e) => setPForm({ ...pForm, tasa: e.target.value })} />
              </label>
            ) : null}
            <label className={label}>
              Deducción única (UT)
              <input className={input} inputMode="decimal" value={pForm.deduccion} onChange={(e) => setPForm({ ...pForm, deduccion: e.target.value })} />
            </label>
            <div className="flex items-end">
              <button type="button" onClick={() => void guardarParams()} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">
                Guardar parámetros
              </button>
            </div>
          </div>
          {params.length ? (
            <ul className="text-xs text-zinc-400">
              {params.map((p) => (
                <li key={p.id}>
                  Desde {p.vigente_desde}: UT {p.unidad_tributaria_ves ?? 'sin definir'} ({p.ut_modo === 'tasa_bcv_moneda_mayor' ? 'tasa BCV moneda de mayor valor' : 'fijo'}) · deducción única {p.deduccion_unica_ut} UT ·{' '}
                  {p.tarifa.length} tramos de la tarifa N° 1
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="space-y-3">
          <input className={input} placeholder="Buscar trabajador o cédula" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          {cargando ? (
            <p className="text-sm text-zinc-500">Cargando…</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full text-sm">
                <thead className="bg-white/[0.04] text-left text-xs text-zinc-400">
                  <tr>
                    <th className="px-3 py-2">Trabajador</th>
                    <th className="px-3 py-2">Cédula</th>
                    <th className="px-3 py-2">Declaración AR-I</th>
                    <th className="px-3 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {lista.slice(0, 300).map((t) => {
                    const a = ariDe.get(t.id);
                    return (
                      <tr key={t.id} className="border-t border-white/5">
                        <td className="px-3 py-2">{t.nombre_completo ?? '—'}</td>
                        <td className="px-3 py-2 font-mono text-xs">{t.cedula ?? t.documento ?? ''}</td>
                        <td className="px-3 py-2">{a ? pct(a.porcentaje_retencion) : 'Sin AR-I'}</td>
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => abrir(t)} className="mr-2 text-xs font-semibold text-[#FFD60A] underline">
                            AR-I
                          </button>
                          <a
                            className="text-xs font-semibold text-sky-300 underline"
                            href={apiUrl(`/api/rrhh/islr/arc/${t.id}?anio=${anio}`)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            AR-C
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {sel ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-lg space-y-3 rounded-2xl border border-white/10 bg-[#0A0A0F] p-5">
              <h2 className="text-lg font-bold text-white">AR-I {anio}: {sel.nombre_completo}</h2>
              <label className={label}>
                Remuneración anual estimada (Bs.)
                <input className={input} inputMode="decimal" value={form.rem} onChange={(e) => setForm({ ...form, rem: e.target.value })} />
              </label>
              <label className={label}>
                Desgravamen
                <select className={input} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
                  <option value="unica">Deducción única (774 UT)</option>
                  <option value="detallado">Desgravámenes detallados</option>
                </select>
              </label>
              {form.tipo === 'detallado' ? (
                <label className={label}>
                  Desgravámenes detallados (Bs.)
                  <input className={input} inputMode="decimal" value={form.det} onChange={(e) => setForm({ ...form, det: e.target.value })} />
                </label>
              ) : null}
              <label className={label}>
                Cargas familiares
                <input className={input} inputMode="numeric" value={form.cargas} onChange={(e) => setForm({ ...form, cargas: e.target.value })} />
              </label>
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input type="checkbox" checked={form.manual} onChange={(e) => setForm({ ...form, manual: e.target.checked })} />
                Usar un porcentaje escrito a mano
              </label>
              {form.manual ? (
                <label className={label}>
                  Porcentaje de retención (%)
                  <input className={input} inputMode="decimal" value={form.pct} onChange={(e) => setForm({ ...form, pct: e.target.value })} />
                </label>
              ) : null}
              <ComparacionPaquetePanel empleadoId={sel.id} fecha={`${anio}-12-31`} titulo="Paquete y convención / LOTTT" />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSel(null)} className="rounded-xl border border-white/15 px-4 py-2 text-sm">
                  Cancelar
                </button>
                <button type="button" onClick={() => void guardarAri()} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">
                  Guardar
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
