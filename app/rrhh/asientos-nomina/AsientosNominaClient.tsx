'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';
import ComparacionPaquetePanel from '@/components/rrhh/ComparacionPaquetePanel';

type Linea = { cuenta: string; nombre: string; descripcion: string; debe: number; haber: number };
type Asiento = {
  id: string;
  origen: 'obra' | 'oficina';
  periodo_id: string;
  entidad_id: string | null;
  entidad_nombre?: string | null;
  numero: number | null;
  tipo: 'aprobacion' | 'pago';
  fecha: string;
  descripcion: string;
  total_debe_ves: number;
  total_haber_ves: number;
  lineas: Linea[];
};
type Cuenta = { clave: string; codigo: string; nombre: string; lado: string };
type Entidad = { id: string; nombre: string };
type Pago = { origen: string; periodo_id: string; fecha_pago: string; instrumento: string; referencia: string | null; monto_ves: number };
type Grupo = { id: string; entidad_id: string | null; nombre: string; frecuencia: string; moneda: string; cuenta_nomina_por_pagar: string; activo: boolean };

const input = 'mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-sm text-white outline-none focus:border-orange-500';
const bs = (v: number) => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function AsientosNominaClient() {
  const [asientos, setAsientos] = useState<Asiento[]>([]);
  const [entidades, setEntidades] = useState<Entidad[]>([]);
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [entidadId, setEntidadId] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [plan, setPlan] = useState<Cuenta[]>([]);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [pagoForm, setPagoForm] = useState({ fecha_pago: new Date().toISOString().slice(0, 10), instrumento: '', referencia: '' });
  const [grupoForm, setGrupoForm] = useState({ nombre: '', frecuencia: 'semanal', moneda: 'VES', cuenta: '2.4.01', entidad_id: '' });

  const cargar = useCallback(async () => {
    const q = entidadId ? '?entidad_id=' + encodeURIComponent(entidadId) : '';
    const res = await fetch(apiUrl('/api/rrhh/asientos-nomina' + q), { credentials: 'include', cache: 'no-store' });
    const j = (await res.json().catch(() => ({}))) as { asientos?: Asiento[]; entidades?: Entidad[]; pagos?: Pago[]; aviso?: string | null; error?: string };
    if (!res.ok) toast.error(j.error ?? 'No se pudieron cargar los asientos.');
    setAsientos(j.asientos ?? []);
    setEntidades(j.entidades ?? []);
    setPagos(j.pagos ?? []);
    setAviso(j.aviso ?? null);
  }, [entidadId]);

  const cargarPlan = useCallback(async () => {
    if (!entidadId) {
      setPlan([]);
      return;
    }
    const res = await fetch(apiUrl('/api/rrhh/asientos-nomina/plan-cuentas?entidad_id=' + encodeURIComponent(entidadId)), { credentials: 'include' });
    const j = (await res.json().catch(() => ({}))) as { plan?: Cuenta[] };
    setPlan(j.plan ?? []);
  }, [entidadId]);

  const cargarGrupos = useCallback(async () => {
    const res = await fetch(apiUrl('/api/rrhh/grupos-nomina'), { credentials: 'include' });
    const j = (await res.json().catch(() => ({}))) as { grupos?: Grupo[] };
    setGrupos(j.grupos ?? []);
  }, []);

  useEffect(() => {
    void cargar();
    void cargarPlan();
  }, [cargar, cargarPlan]);
  useEffect(() => {
    void cargarGrupos();
  }, [cargarGrupos]);

  const pagoDe = (a: Asiento) => pagos.find((p) => p.origen === a.origen && p.periodo_id === a.periodo_id);

  async function registrarPago(a: Asiento) {
    const res = await fetch(apiUrl('/api/rrhh/asientos-nomina/pago'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origen: a.origen, periodo_id: a.periodo_id, ...pagoForm }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      toast.error(j.error ?? 'No se pudo registrar el pago.');
      return;
    }
    toast.success('Pago registrado. Se generó el asiento Debe nómina por pagar / Haber bancos.');
    await cargar();
  }

  async function guardarPlan() {
    const res = await fetch(apiUrl('/api/rrhh/asientos-nomina/plan-cuentas'), {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entidad_id: entidadId, cuentas: plan }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string; plan?: Cuenta[] };
    if (!res.ok) {
      toast.error(j.error ?? 'No se pudo guardar el plan de cuentas.');
      return;
    }
    setPlan(j.plan ?? plan);
    toast.success('Plan de cuentas guardado.');
  }

  async function guardarGrupo() {
    const res = await fetch(apiUrl('/api/rrhh/grupos-nomina'), {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nombre: grupoForm.nombre,
        frecuencia: grupoForm.frecuencia,
        moneda: grupoForm.moneda,
        cuenta_nomina_por_pagar: grupoForm.cuenta,
        entidad_id: grupoForm.entidad_id || null,
      }),
    });
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      toast.error(j.error ?? 'No se pudo guardar el grupo.');
      return;
    }
    toast.success('Grupo de nómina guardado.');
    setGrupoForm({ ...grupoForm, nombre: '' });
    await cargarGrupos();
  }

  const exportQ = entidadId ? '&entidad_id=' + encodeURIComponent(entidadId) : '';

  return (
    <div className="min-h-screen bg-[#0A0A0F] px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white">Asientos de nómina</h1>
            <p className="text-sm text-zinc-400">
              Al aprobar una nómina se congelan los recibos y la tasa BCV, y se genera el asiento. El pago debita nómina por pagar y acredita bancos.
            </p>
          </div>
          <div className="flex gap-2">
            <a className="rounded-xl border border-white/15 px-3 py-2 text-sm" href={apiUrl('/api/rrhh/asientos-nomina?formato=csv' + exportQ)}>
              CSV
            </a>
            <a className="rounded-xl border border-white/15 px-3 py-2 text-sm" href={apiUrl('/api/rrhh/asientos-nomina?formato=xlsx' + exportQ)}>
              Excel
            </a>
          </div>
        </div>

        <label className="block max-w-sm text-xs text-zinc-400">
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

        {aviso ? <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-sm text-amber-200">{aviso}</div> : null}

        <div className="space-y-3">
          {asientos.map((a) => {
            const pago = pagoDe(a);
            const key = a.id;
            return (
              <article key={key} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setAbierto(abierto === key ? null : key)}>
                  <span>
                    <span className="font-semibold text-white">
                      {a.numero != null ? 'AS-' + String(a.numero).padStart(6, '0') : 'Asiento'} · {a.tipo === 'pago' ? 'Pago' : 'Aprobación'}
                    </span>
                    <span className="ml-2 text-sm text-zinc-400">
                      {a.fecha} · {a.descripcion}
                    </span>
                  </span>
                  <span className="text-sm text-zinc-300">Bs. {bs(a.total_debe_ves)}</span>
                </button>
                {abierto === key ? (
                  <div className="mt-3 space-y-3">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-zinc-500">
                        <tr>
                          <th className="py-1">Cuenta</th>
                          <th>Nombre</th>
                          <th className="text-right">Debe (Bs.)</th>
                          <th className="text-right">Haber (Bs.)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {a.lineas.map((l, i) => (
                          <tr key={i} className="border-t border-white/5">
                            <td className="py-1 font-mono text-xs">{l.cuenta}</td>
                            <td>{l.nombre}</td>
                            <td className="text-right">{l.debe ? bs(l.debe) : ''}</td>
                            <td className="text-right">{l.haber ? bs(l.haber) : ''}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {a.tipo === 'aprobacion' ? (
                      <div className="space-y-2 rounded-xl border border-white/10 p-3">
                        <div className="flex flex-wrap gap-2">
                          <a
                            className="rounded-lg border border-white/15 px-3 py-1.5 text-xs"
                            href={apiUrl('/api/rrhh/asientos-nomina/pago?origen=' + a.origen + '&periodo_id=' + a.periodo_id)}
                          >
                            Descargar lista de neto a pagar (Excel)
                          </a>
                        </div>
                        {pago ? (
                          <p className="text-xs text-emerald-300">
                            Pagada el {pago.fecha_pago} · {pago.instrumento}
                            {pago.referencia ? ' · ' + pago.referencia : ''} · Bs. {bs(pago.monto_ves)}
                          </p>
                        ) : (
                          <div className="grid gap-2 sm:grid-cols-4">
                            <label className="text-xs text-zinc-400">
                              Fecha
                              <input type="date" className={input} value={pagoForm.fecha_pago} onChange={(e) => setPagoForm({ ...pagoForm, fecha_pago: e.target.value })} />
                            </label>
                            <label className="text-xs text-zinc-400">
                              Instrumento (banco o cuenta)
                              <input className={input} value={pagoForm.instrumento} onChange={(e) => setPagoForm({ ...pagoForm, instrumento: e.target.value })} />
                            </label>
                            <label className="text-xs text-zinc-400">
                              Referencia
                              <input className={input} value={pagoForm.referencia} onChange={(e) => setPagoForm({ ...pagoForm, referencia: e.target.value })} />
                            </label>
                            <div className="flex items-end">
                              <button type="button" onClick={() => void registrarPago(a)} className="rounded-xl bg-orange-600 px-3 py-2 text-sm font-bold text-white">
                                Registrar pago
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : null}
                    <ComparacionPaquetePanel origen={a.origen} periodoId={a.periodo_id} fecha={a.fecha} entidadId={a.entidad_id} titulo="Vista previa: costo de beneficios por paquete y por convención / LOTTT" />
                  </div>
                ) : null}
              </article>
            );
          })}
          {!asientos.length ? <p className="text-sm text-zinc-500">No hay asientos. Aparecen cuando hay nóminas aprobadas o pagadas.</p> : null}
        </div>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-sm font-semibold text-[#FFD60A]">Plan de cuentas de nómina</p>
          {!entidadId ? <p className="text-xs text-zinc-400">Elige una entidad para ver y ajustar sus cuentas. Por defecto: 6.5.01, 6.5.02, 6.5.03, 2.4.01 a 2.4.07 y 1.1.02.</p> : null}
          {plan.length ? (
            <>
              <div className="grid gap-2">
                {plan.map((c, i) => (
                  <div key={c.clave} className="grid gap-2 sm:grid-cols-[1fr_140px_2fr]">
                    <span className="self-center text-xs text-zinc-400">{c.clave}</span>
                    <input className={input} value={c.codigo} onChange={(e) => setPlan(plan.map((x, j) => (j === i ? { ...x, codigo: e.target.value } : x)))} />
                    <input className={input} value={c.nombre} onChange={(e) => setPlan(plan.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} />
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => void guardarPlan()} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">
                Guardar plan de cuentas
              </button>
            </>
          ) : null}
        </section>

        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-sm font-semibold text-[#FFD60A]">Grupos de nómina</p>
          <p className="text-xs text-zinc-400">Frecuencia, moneda y cuenta de nómina por pagar (por defecto 2.4.01).</p>
          <div className="grid gap-2 sm:grid-cols-5">
            <input className={input} placeholder="Nombre, ej. Operaciones" value={grupoForm.nombre} onChange={(e) => setGrupoForm({ ...grupoForm, nombre: e.target.value })} />
            <select className={input} value={grupoForm.frecuencia} onChange={(e) => setGrupoForm({ ...grupoForm, frecuencia: e.target.value })}>
              <option value="semanal">Semanal</option>
              <option value="quincenal">Quincenal</option>
              <option value="mensual">Mensual</option>
            </select>
            <select className={input} value={grupoForm.moneda} onChange={(e) => setGrupoForm({ ...grupoForm, moneda: e.target.value })}>
              <option value="VES">VES</option>
              <option value="USD">USD</option>
            </select>
            <input className={input} value={grupoForm.cuenta} onChange={(e) => setGrupoForm({ ...grupoForm, cuenta: e.target.value })} />
            <select className={input} value={grupoForm.entidad_id} onChange={(e) => setGrupoForm({ ...grupoForm, entidad_id: e.target.value })}>
              <option value="">Todas las entidades</option>
              {entidades.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={() => void guardarGrupo()} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">
            Guardar grupo
          </button>
          <ul className="text-sm text-zinc-300">
            {grupos.map((g) => (
              <li key={g.id}>
                {g.nombre} · {g.frecuencia} · {g.moneda} · {g.cuenta_nomina_por_pagar}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
