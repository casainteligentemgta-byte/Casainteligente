'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Download, RefreshCw, Settings } from 'lucide-react';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { apiUrl } from '@/lib/http/apiUrl';
import ComparacionPaquetePanel from '@/components/rrhh/ComparacionPaquetePanel';
import type { NominaOficinaRespuesta, FilaNominaOficina } from '@/lib/nomina/nominaOficinaServer';
import type { PeriodoGuardadoOficina } from '@/lib/nomina/nominaOficinaGuardar';
import { moverPeriodoOficina, type FrecuenciaNominaOficina } from '@/lib/nomina/nominaOficinaPeriodo';

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';

const bs = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function fmtFecha(s: string): string {
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function hoyCaracas(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

const ETIQUETA_ESTADO: Record<string, string> = {
  borrador: 'Borrador',
  calculado: 'Guardada',
  aprobado: 'Aprobada / cerrada',
  pagado: 'Pagada',
};

const FRECUENCIAS: Array<{ v: FrecuenciaNominaOficina; t: string }> = [
  { v: 'semanal', t: 'Semanal (viernes)' },
  { v: 'quincenal', t: 'Quincenal' },
  { v: 'mensual', t: 'Mensual' },
];

function Linea({ label, ves, dol, fuerte, color }: { label: string; ves: number | null; dol: number | null; fuerte?: boolean; color?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-2 py-0.5 ${fuerte ? 'font-semibold' : ''}`}>
      <span className="text-zinc-400">{label}</span>
      <span className={`text-right tabular-nums ${color ?? ''}`}>
        {bs(ves)} Bs
        <span className="ml-1.5 text-[11px] text-zinc-500">$ {usd(dol)}</span>
      </span>
    </div>
  );
}

function TarjetaTrabajador({ f, tasa }: { f: FilaNominaOficina; tasa: number }) {
  const c = f.calculo;
  const d = c?.deducciones;
  const p = d?.aportesPatronales;
  const u = (v: number | undefined) => (v == null || !(tasa > 0) ? null : v / tasa);
  return (
    <li className={card}>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{f.nombre}</p>
          <p className="text-xs text-zinc-500">
            {[f.cedula, f.cargo, f.entidad_nombre].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="text-right text-xs">
          <p className="text-zinc-500">Salario mensual (ficha)</p>
          <p className="font-semibold tabular-nums">
            {f.salario_mensual_ficha == null
              ? '—'
              : `${bs(f.salario_mensual_ficha)} ${f.salario_mensual_moneda === 'USD' ? 'USD' : 'Bs'}`}
          </p>
        </div>
      </div>
      {f.sin_salario || !c || !d || !p ? (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Sin salario mensual en la ficha. Complételo en{' '}
          <Link href={'/rrhh/trabajadores/' + f.id} className="underline">
            la ficha del trabajador
          </Link>
          .
        </p>
      ) : (
        <>
          <div className="text-xs">
            <Linea label="Salario del período" ves={c.salarioPeriodoVes} dol={c.salarioPeriodoUsd} />
            <Linea label="Cestaticket" ves={c.cestaticketVes} dol={c.cestaticketUsd} />
            <Linea label="Complemento hasta ingreso mínimo" ves={c.complementoGarantiaVes} dol={c.complementoGarantiaUsd} />
            <Linea label="Total asignaciones" ves={c.brutoVes} dol={c.brutoUsd} fuerte />
            <div className="my-1 border-t border-white/5" />
            <Linea label="IVSS trabajador" ves={-d.ivssVes} dol={-d.ivssUsd} color="text-rose-300" />
            <Linea label="RPE trabajador" ves={-d.rpeVes} dol={-d.rpeUsd} color="text-rose-300" />
            <Linea label="FAOV trabajador" ves={-d.faovVes} dol={-d.faovUsd} color="text-rose-300" />
            <Linea label="Neto a pagar" ves={c.netoVes} dol={c.netoUsd} fuerte color="text-emerald-300" />
          </div>
          <details className="mt-2 text-xs">
            <summary className="cursor-pointer text-zinc-400">
              Aportes patronales: {bs(p.totalVes)} Bs <span className="text-zinc-500">($ {usd(p.totalUsd)})</span>
            </summary>
            <div className="mt-1 pl-2">
              <Linea label="IVSS patronal" ves={p.ivssVes} dol={u(p.ivssVes)} />
              <Linea label="RPE patronal" ves={p.rpeVes} dol={u(p.rpeVes)} />
              <Linea label="FAOV patronal" ves={p.faovVes} dol={u(p.faovVes)} />
              <Linea label={`INCES patronal${d.incesAplica ? '' : ' (no aplica)'}`} ves={p.incesVes} dol={u(p.incesVes)} />
              <Linea label="Pensiones 9 %" ves={p.pensionesVes} dol={u(p.pensionesVes)} />
              <Linea label={`LOPCYMAT ${(d.lopcymatTasa * 100).toFixed(4)} %`} ves={p.lopcymatVes} dol={u(p.lopcymatVes)} />
            </div>
          </details>
        </>
      )}
    </li>
  );
}

export default function NominaOficinaClient() {
  const [frecuencia, setFrecuencia] = useState<FrecuenciaNominaOficina>('semanal');
  const [fecha, setFecha] = useState<string>(hoyCaracas());
  const [entidadId, setEntidadId] = useState<string>('');
  const [grupoId, setGrupoId] = useState<string>('');
  const [grupos, setGrupos] = useState<Array<{ id: string; nombre: string; frecuencia: string; moneda: string; cuenta_nomina_por_pagar: string }>>([]);
  useEffect(() => {
    void fetch(apiUrl('/api/rrhh/grupos-nomina'), { credentials: 'include' })
      .then((r) => r.json())
      .then((j: { grupos?: typeof grupos }) => setGrupos(j.grupos ?? []))
      .catch(() => setGrupos([]));
  }, []);
  const [data, setData] = useState<NominaOficinaRespuesta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [periodoId, setPeriodoId] = useState<string>('');
  const [guardado, setGuardado] = useState<PeriodoGuardadoOficina | null>(null);
  const [esAdmin, setEsAdmin] = useState(false);
  const [historico, setHistorico] = useState<PeriodoGuardadoOficina[]>([]);
  const [verHistorico, setVerHistorico] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const query = useMemo(() => {
    const q = new URLSearchParams({ frecuencia, fecha });
    if (entidadId) q.set('entidad_id', entidadId);
    if (grupoId) q.set('grupo_id', grupoId);
    if (periodoId) q.set('periodo_id', periodoId);
    return q.toString();
  }, [frecuencia, fecha, entidadId, periodoId, grupoId]);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const r = await fetch(apiUrl('/api/rrhh/nomina-oficina?' + query), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo calcular la nómina de oficina');
      setData(j as NominaOficinaRespuesta);
      const jj = j as { guardado?: PeriodoGuardadoOficina | null; es_admin?: boolean };
      setGuardado(jj.guardado ?? null);
      setEsAdmin(Boolean(jj.es_admin));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setCargando(false);
    }
  }, [query]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const cargarHistorico = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/nomina-oficina/historial' + (entidadId ? '?entidad_id=' + encodeURIComponent(entidadId) : '')), {
        cache: 'no-store',
      });
      const j = await r.json();
      if (r.ok) setHistorico((j.periodos ?? []) as PeriodoGuardadoOficina[]);
    } catch {
      /* histórico opcional */
    }
  }, [entidadId]);

  useEffect(() => {
    void cargarHistorico();
  }, [cargarHistorico, guardado]);

  const guardar = async (borrador: boolean) => {
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const r = await fetch(apiUrl('/api/rrhh/nomina-oficina'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frecuencia, fecha: data?.periodo.inicio ?? fecha, entidad_id: entidadId || null, borrador, grupo_id: grupoId || null }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo guardar');
      setAviso(borrador ? 'Borrador guardado.' : 'Nómina guardada.');
      setPeriodoId('');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  };

  const cambiarEstado = async (hacia: 'aprobado' | 'pagado' | 'calculado') => {
    if (!guardado) return;
    if (hacia === 'calculado' && !window.confirm('¿Reabrir esta nómina? Volverá a poder modificarse.')) return;
    setOcupado(true);
    setError(null);
    setAviso(null);
    try {
      const r = await fetch(apiUrl('/api/rrhh/nomina-oficina/estado'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodo_id: guardado.id, hacia }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo cambiar el estado');
      setAviso(hacia === 'aprobado' ? 'Nómina aprobada y cerrada.' : hacia === 'pagado' ? 'Nómina marcada como pagada.' : 'Nómina reabierta.');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  };

  const abrirGuardada = (h: PeriodoGuardadoOficina) => {
    setFrecuencia(h.frecuencia);
    setFecha(h.periodo_inicio);
    setEntidadId(h.entidad_id ?? '');
    setPeriodoId(h.id);
    setVerHistorico(false);
  };

  const mover = (delta: -1 | 1) => {
    setPeriodoId('');
    if (data) setFecha(moverPeriodoOficina(data.periodo, delta));
  };

  const congelada = guardado?.estado === 'aprobado' || guardado?.estado === 'pagado';
  const t = data?.totales;
  const tasa = data?.tasa_bcv ?? 0;
  const u = (v: number) => (tasa > 0 ? v / tasa : null);
  const ctx = data?.contexto_patronal;

  return (
    <div className="min-h-screen bg-zinc-950 px-3 py-5 text-zinc-100 sm:px-4 sm:py-6">
      <div className="mx-auto max-w-4xl">
        <RrhhSubnavEnlaces className="mb-4" />
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <Link href="/rrhh" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
              <ArrowLeft className="h-3.5 w-3.5" /> RRHH
            </Link>
            <h1 className="text-xl font-bold">Nómina del personal de oficina</h1>
            <p className="text-xs text-zinc-400">
              LOTTT · salario de la ficha, cestaticket, complemento hasta el ingreso mínimo integral, deducciones y aportes.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/rrhh/liquidaciones/configuracion"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs font-semibold hover:bg-white/5"
            >
              <Settings className="h-3.5 w-3.5" /> Configuración
            </Link>
            <a
              href={apiUrl('/api/rrhh/nomina-oficina?' + query + '&formato=excel')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600/80 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
            >
              <Download className="h-3.5 w-3.5" /> Excel
            </a>
          </div>
        </div>

        <section className={card + ' mb-4'}>
          <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-black/30 p-1">
            {FRECUENCIAS.map((f) => (
              <button
                key={f.v}
                type="button"
                onClick={() => { setPeriodoId(''); setFrecuencia(f.v); }}
                className={`min-h-[2.5rem] rounded-lg text-xs font-semibold ${
                  frecuencia === f.v ? 'bg-sky-600/70 text-white' : 'text-zinc-300 hover:bg-white/5'
                }`}
              >
                {f.t}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => mover(-1)}
              aria-label="Período anterior"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 hover:bg-white/5"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex-1 text-center">
              <p className="text-sm font-semibold">{data?.periodo.etiqueta ?? '…'}</p>
              {data?.periodo.fechaPago ? (
                <p className="text-xs font-semibold text-sky-300">Pago: viernes {fmtFecha(data.periodo.fechaPago)}</p>
              ) : null}
              {data ? (
                <p className="text-[11px] text-zinc-500">
                  {data.periodo.semanas} {data.periodo.semanas === 1 ? 'lunes' : 'lunes'} en el período · fracción del mes{' '}
                  {data.periodo.fraccionMes.toLocaleString('es-VE', { maximumFractionDigits: 4 })}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => mover(1)}
              aria-label="Período siguiente"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 hover:bg-white/5"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">
              Fecha dentro del período
              <input
                type="date"
                value={fecha}
                onChange={(e) => { if (e.target.value) { setPeriodoId(''); setFecha(e.target.value); } }}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-zinc-100"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Entidad / empresa
              <select
                value={entidadId}
                onChange={(e) => { setPeriodoId(''); setEntidadId(e.target.value); }}
                className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-zinc-100"
              >
                <option value="">Todas las entidades</option>
                {(data?.entidades ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {data ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
              <span>
                Tasa BCV: <b className="text-zinc-200">{bs(data.tasa_bcv)} Bs/USD</b> ({data.tasa_bcv_fecha}
                {data.tasa_bcv_estado === 'desactualizada' ? ', desactualizada' : ''})
              </span>
              <span>
                Cestaticket oficina {usd(data.config.cestaticket_oficina_mensual_usd)} USD/mes · ingreso mínimo integral{' '}
                {usd(data.config.ingreso_minimo_integral_usd)} USD/mes
                {data.config.oficina_garantiza_ingreso_minimo ? '' : ' (sin garantía)'}
              </span>
              <button
                type="button"
                onClick={() => void cargar()}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 hover:bg-white/5"
              >
                <RefreshCw className={`h-3 w-3 ${cargando ? 'animate-spin' : ''}`} /> Actualizar
              </button>
            </div>
          ) : null}
          {ctx && data?.entidad_id ? (
            <p className="mt-1 text-[11px] text-zinc-500">
              Trabajadores de la entidad para INCES:{' '}
              {ctx.trabajadores_entidad == null ? 'sin datos (INCES se aplica)' : `${ctx.trabajadores_entidad} (${ctx.fuente_trabajadores})`}
              {' · '}umbral {data.config.inces_min_trabajadores}
            </p>
          ) : null}
        </section>

        {data ? (
          <section className={card + ' mb-4'}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Guardar y cerrar</h2>
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  !guardado
                    ? 'bg-zinc-700/60 text-zinc-200'
                    : guardado.estado === 'pagado'
                      ? 'bg-sky-600/40 text-sky-100'
                      : guardado.estado === 'aprobado'
                        ? 'bg-emerald-600/40 text-emerald-100'
                        : 'bg-amber-600/40 text-amber-100'
                }`}
              >
                {!guardado ? 'Sin guardar' : ETIQUETA_ESTADO[guardado.estado] ?? guardado.estado}
              </span>
            </div>
            {guardado?.guardado_at ? (
              <p className="mb-2 text-[11px] text-zinc-500">
                Último guardado: {new Date(guardado.guardado_at).toLocaleString('es-VE', { timeZone: 'America/Caracas' })}
                {guardado.aprobado_at
                  ? ` · aprobada ${new Date(guardado.aprobado_at).toLocaleString('es-VE', { timeZone: 'America/Caracas' })}`
                  : ''}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {!congelada ? (
                <>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => void guardar(true)}
                    className="min-h-[2.5rem] rounded-xl border border-white/10 px-3 text-xs font-semibold hover:bg-white/5 disabled:opacity-50"
                  >
                    Guardar borrador
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => void guardar(false)}
                    className="min-h-[2.5rem] rounded-xl bg-sky-600/80 px-3 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
                  >
                    {guardado ? 'Guardar y recalcular' : 'Guardar nómina'}
                  </button>
                  {guardado ? (
                    <button
                      type="button"
                      disabled={ocupado || !esAdmin}
                      title={esAdmin ? '' : 'Solo un administrador puede aprobar'}
                      onClick={() => void cambiarEstado('aprobado')}
                      className="min-h-[2.5rem] rounded-xl bg-emerald-600/80 px-3 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                    >
                      Aprobar y cerrar
                    </button>
                  ) : null}
                </>
              ) : null}
              {guardado?.estado === 'aprobado' ? (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => void cambiarEstado('pagado')}
                  className="min-h-[2.5rem] rounded-xl bg-sky-600/80 px-3 text-xs font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
                >
                  Marcar pagada
                </button>
              ) : null}
              {congelada ? (
                <button
                  type="button"
                  disabled={ocupado || !esAdmin}
                  title={esAdmin ? '' : 'Solo un administrador puede reabrir'}
                  onClick={() => void cambiarEstado('calculado')}
                  className="min-h-[2.5rem] rounded-xl border border-amber-400/40 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-500/10 disabled:opacity-50"
                >
                  Reabrir
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setVerHistorico((v) => !v)}
                className="min-h-[2.5rem] rounded-xl border border-white/10 px-3 text-xs font-semibold hover:bg-white/5"
              >
                Histórico ({historico.length})
              </button>
            </div>
            {guardado && !esAdmin && guardado.estado !== 'pagado' ? (
              <p className="mt-2 text-[11px] text-zinc-500">Aprobar, cerrar y reabrir: solo un administrador.</p>
            ) : null}
            {aviso ? <p className="mt-2 text-xs text-emerald-300">{aviso}</p> : null}
            {verHistorico ? (
              <ul className="mt-3 divide-y divide-white/5 text-xs">
                {historico.length === 0 ? <li className="py-2 text-zinc-500">Todavía no hay nóminas guardadas.</li> : null}
                {historico.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <p className="font-semibold">
                        {h.clave} · pago viernes {fmtFecha(h.fecha_pago)}
                      </p>
                      <p className="text-zinc-500">
                        {[h.entidad_nombre ?? 'Todas las entidades', ETIQUETA_ESTADO[h.estado] ?? h.estado,
                          h.totales && 'neto_ves' in h.totales ? `neto ${bs(h.totales.neto_ves)} Bs` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => abrirGuardada(h)}
                      className="rounded-lg border border-white/10 px-2.5 py-1.5 font-semibold hover:bg-white/5"
                    >
                      Ver
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}

        {error ? <p className="mb-3 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p> : null}
        {cargando && !data ? <p className="text-xs text-zinc-500">Calculando nómina de oficina…</p> : null}

        {data && t ? (
          <>
            <section className={card + ' mb-4'}>
              <h2 className="mb-2 text-sm font-semibold">Totales del período</h2>
              <div className="text-xs">
                <div className="flex justify-between py-0.5">
                  <span className="text-zinc-400">Trabajadores de oficina</span>
                  <span className="tabular-nums">
                    {t.trabajadores}
                    {t.sin_salario ? <span className="ml-1 text-amber-300">({t.sin_salario} sin salario)</span> : null}
                  </span>
                </div>
                <Linea label="Salario del período" ves={t.salario_ves} dol={t.salario_usd} />
                <Linea label="Cestaticket" ves={t.cestaticket_ves} dol={t.cestaticket_usd} />
                <Linea label="Complemento hasta ingreso mínimo" ves={t.complemento_ves} dol={t.complemento_usd} />
                <Linea label="Total asignaciones" ves={t.bruto_ves} dol={t.bruto_usd} fuerte />
                <div className="my-1 border-t border-white/5" />
                <Linea label="IVSS trabajador" ves={t.ivss_trabajador_ves} dol={u(t.ivss_trabajador_ves)} color="text-rose-300" />
                <Linea label="RPE trabajador" ves={t.rpe_trabajador_ves} dol={u(t.rpe_trabajador_ves)} color="text-rose-300" />
                <Linea label="FAOV trabajador" ves={t.faov_trabajador_ves} dol={u(t.faov_trabajador_ves)} color="text-rose-300" />
                <Linea label="Deducciones trabajador" ves={t.deducciones_ves} dol={t.deducciones_usd} />
                <Linea label="Neto a pagar" ves={t.neto_ves} dol={t.neto_usd} fuerte color="text-emerald-300" />
                <div className="my-1 border-t border-white/5" />
                <Linea label="IVSS patronal" ves={t.patronal_ivss_ves} dol={u(t.patronal_ivss_ves)} />
                <Linea label="RPE patronal" ves={t.patronal_rpe_ves} dol={u(t.patronal_rpe_ves)} />
                <Linea label="FAOV patronal" ves={t.patronal_faov_ves} dol={u(t.patronal_faov_ves)} />
                <Linea label="INCES patronal" ves={t.patronal_inces_ves} dol={u(t.patronal_inces_ves)} />
                <Linea label="Pensiones 9 %" ves={t.patronal_pensiones_ves} dol={u(t.patronal_pensiones_ves)} />
                <Linea label="LOPCYMAT" ves={t.patronal_lopcymat_ves} dol={u(t.patronal_lopcymat_ves)} />
                <Linea label="Aportes patronales" ves={t.patronal_total_ves} dol={t.patronal_total_usd} fuerte />
                <Linea label="Costo total empresa" ves={t.costo_empresa_ves} dol={t.costo_empresa_usd} fuerte color="text-sky-300" />
              </div>
            </section>

            {data.filas.length === 0 ? (
              <p className={card + ' text-xs text-zinc-400'}>
                No hay personal de oficina activo{data.entidad_id ? ' en esta entidad' : ''}. Regístrelo en{' '}
                <Link href="/rrhh/trabajadores/nuevo" className="text-sky-300 underline">
                  Nuevo trabajador
                </Link>{' '}
                eligiendo el tipo «oficina».
              </p>
            ) : (
              <ul className="grid gap-3">
                {data.filas.map((f) => (
                  <TarjetaTrabajador key={f.id} f={f} tasa={tasa} />
                ))}
              </ul>
            )}
            <p className="mt-4 text-[11px] text-zinc-500">
              Los montos en USD usan la tasa BCV indicada.
            </p>
          </>
        ) : null}
        <label className="mt-3 block text-xs text-zinc-400">
          Grupo de nómina
          <select className="mt-1 rounded-lg border border-white/10 bg-white/5 px-2 py-2 text-sm text-white" value={grupoId} onChange={(e) => { setPeriodoId(''); setGrupoId(e.target.value); }}>
            <option value="">Sin grupo (frecuencia elegida arriba)</option>
            {grupos.map((g) => (
              <option key={g.id} value={g.id}>{g.nombre} · {g.frecuencia} · {g.moneda} · {g.cuenta_nomina_por_pagar}</option>
            ))}
          </select>
        </label>
        {grupoId ? <p className="text-xs text-zinc-500">El grupo define la frecuencia, la moneda y la cuenta de nómina por pagar. Si el grupo tiene trabajadores asignados, solo entran ellos.</p> : null}
        {periodoId ? (
          <ComparacionPaquetePanel origen="oficina" periodoId={periodoId} titulo="Nómina de oficina: beneficios por paquete y por convención / LOTTT" />
        ) : null}
      </div>
    </div>
  );
}
