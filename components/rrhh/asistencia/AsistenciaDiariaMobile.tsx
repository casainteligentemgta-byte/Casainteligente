'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Users } from 'lucide-react';
import { useOfflineAsistencia } from '@/hooks/useOfflineAsistencia';
import {
  COLOR_ESTADO_ASISTENCIA,
  ESTADOS_ASISTENCIA,
  ETIQUETA_ESTADO_ASISTENCIA,
  type EstadoAsistencia,
} from '@/lib/rrhh/asistencia/estados';
import { crearSyncAsistenciaApi, type AsistenciaPendiente } from '@/lib/rrhh/asistencia/colaAsistenciaOffline';
import {
  MUESTRA_SITIO,
  MUESTRA_TRABAJADORES_DIA,
  respuestaPideMuestraLocal,
} from '@/lib/rrhh/asistencia/muestraSinSesion';
import { hrefCierreSemanal, hrefListaTrabajadores } from '@/lib/rrhh/hrefTrabajadores';
import { apiUrl } from '@/lib/http/apiUrl';
import { FERIADOS_LOTTT_RESPALDO } from '@/lib/rrhh/feriadosLaborales';

const FERIADOS_LOTTT_SET = new Set(FERIADOS_LOTTT_RESPALDO.map((f) => f.fecha));

type TrabajadorDia = {
  id: string;
  nombre: string;
  cedula: string;
  oficio: string;
  marca: {
    estado?: EstadoAsistencia;
    horas_extra?: number;
    nocturno?: boolean;
    nota?: string | null;
    primera_entrada?: string | null;
    ultima_salida?: string | null;
  } | null;
};

type Sitio = {
  proyecto_id: string;
  obra_id: string | null;
  obra_nombre: string | null;
  proyecto_nombre: string | null;
};

function hoyIso() {
  return new Date().toISOString().slice(0, 10);
}

export default function AsistenciaDiariaMobile(props: {
  obraId?: string | null;
  proyectoId?: string | null;
  fechaInicial?: string | null;
}) {
  const [fecha, setFecha] = useState(() => (props.fechaInicial ?? hoyIso()).slice(0, 10));
  const [sitio, setSitio] = useState<Sitio | null>(null);
  const [trabajadores, setTrabajadores] = useState<TrabajadorDia[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [expandido, setExpandido] = useState<string | null>(null);
  const [mock, setMock] = useState(false);
  // null = todavía sin respuesta del servidor: se usa la lista LOTTT de respaldo.
  const [feriadoServidor, setFeriadoServidor] = useState<boolean | null>(null);
  const esFeriadoDelDia = feriadoServidor ?? FERIADOS_LOTTT_SET.has(fecha);

  const syncFn = useMemo(
    () =>
      crearSyncAsistenciaApi(async (item: AsistenciaPendiente) => {
        const res = await fetch(apiUrl('/api/rrhh/asistencia/dia'), {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error((j as { hint?: string; error?: string }).hint || (j as { error?: string }).error || 'No se sincronizó');
      }),
    [],
  );

  const offline = useOfflineAsistencia({
    obraId: sitio?.obra_id ?? props.obraId ?? undefined,
    proyectoId: sitio?.proyecto_id ?? props.proyectoId ?? undefined,
    fecha,
    mock,
    syncFn: mock ? undefined : syncFn,
  });

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    setFeriadoServidor(null);
    const p = new URLSearchParams({ fecha });
    if (props.obraId) p.set('obra_id', props.obraId);
    if (props.proyectoId) p.set('proyecto_id', props.proyectoId);
    try {
      const res = await fetch(apiUrl(`/api/rrhh/asistencia/dia?${p}`), { credentials: 'include' });
      const j = await res.json();
      if (respuestaPideMuestraLocal(res, j as { code?: string })) {
        setMock(true);
        setSitio({
          proyecto_id: props.proyectoId || MUESTRA_SITIO.proyecto_id,
          obra_id: props.obraId ?? MUESTRA_SITIO.obra_id,
          obra_nombre: MUESTRA_SITIO.obra_nombre,
          proyecto_nombre: MUESTRA_SITIO.proyecto_nombre,
        });
        setTrabajadores(MUESTRA_TRABAJADORES_DIA);
        return;
      }
      if (!res.ok) throw new Error(j.hint || j.error || 'No se cargó la lista');
      setSitio(j.sitio as Sitio);
      setTrabajadores((j.trabajadores ?? []) as TrabajadorDia[]);
      setFeriadoServidor(typeof j.feriado === 'boolean' ? j.feriado : null);
      setMock(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setCargando(false);
    }
  }, [fecha, props.obraId, props.proyectoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const marcaLocal = useCallback(
    (t: TrabajadorDia): EstadoAsistencia | null => {
      const q = offline.queue.find((x) => x.empleado_id === t.id);
      if (q) return q.estado as EstadoAsistencia;
      return (t.marca?.estado as EstadoAsistencia | undefined) ?? null;
    },
    [offline.queue],
  );

  const marcar = (t: TrabajadorDia, estado: EstadoAsistencia, extra?: Partial<AsistenciaPendiente>) => {
    const pid = sitio?.proyecto_id;
    if (!pid) return;
    offline.enqueue({
      empleado_id: t.id,
      obra_id: sitio?.obra_id,
      proyecto_id: pid,
      fecha,
      estado,
      horas_extra: extra?.horas_extra ?? (Number(t.marca?.horas_extra) || 0),
      nocturno: extra?.nocturno ?? Boolean(t.marca?.nocturno),
      nota: extra?.nota ?? t.marca?.nota,
      primera_entrada: extra?.primera_entrada ?? t.marca?.primera_entrada,
      ultima_salida: extra?.ultima_salida ?? t.marca?.ultima_salida,
      origen: offline.online ? 'capataz' : 'offline',
      feriado: esFeriadoDelDia,
    });
    setTrabajadores((prev) =>
      prev.map((x) =>
        x.id === t.id
          ? {
              ...x,
              marca: {
                estado,
                horas_extra: extra?.horas_extra ?? x.marca?.horas_extra,
                nocturno: extra?.nocturno ?? x.marca?.nocturno,
                nota: extra?.nota ?? x.marca?.nota,
                primera_entrada: extra?.primera_entrada ?? x.marca?.primera_entrada,
                ultima_salida: extra?.ultima_salida ?? x.marca?.ultima_salida,
              },
            }
          : x,
      ),
    );
  };

  const todosPresentes = () => {
    for (const t of trabajadores) marcar(t, 'presente');
  };

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-28 text-zinc-100">
      <div className="mx-auto max-w-lg px-3 pt-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Link href={hrefListaTrabajadores()} className="inline-flex items-center gap-1 text-xs text-sky-300">
            <ArrowLeft className="h-3.5 w-3.5" /> RRHH
          </Link>
          <span
            data-testid="asistencia-estado-conexion"
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              offline.online ? 'bg-emerald-900/60 text-emerald-100' : 'bg-amber-900/70 text-amber-100'
            }`}
          >
            {offline.etiquetaEstado}
          </span>
        </div>

        <h1 className="flex items-center gap-2 text-lg font-bold">
          <Users className="h-5 w-5 text-emerald-300" />
          Asistencia del día
        </h1>
        <p className="mt-1 text-xs text-zinc-400">{sitio?.obra_nombre || sitio?.proyecto_nombre || 'Seleccione una obra'}</p>
        {mock ? (
          <p className="mt-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-zinc-400">
            Muestra local (sin sesión). Las marcas no se guardan en producción.
          </p>
        ) : null}

        <label className="mt-3 block">
          <span className="text-[10px] uppercase text-zinc-500">Fecha</span>
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className="mt-1 h-11 w-full rounded-xl border border-white/10 bg-black/40 px-3 text-sm"
          />
        </label>
        {esFeriadoDelDia ? (
          <p className="mt-1 text-[11px] text-amber-200">Feriado</p>
        ) : null}

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={todosPresentes}
            className="min-h-[44px] flex-1 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white"
          >
            Todos presentes
          </button>
          <Link
            href={hrefCierreSemanal({ obraId: sitio?.obra_id, proyectoId: sitio?.proyecto_id, semana: fecha })}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-white/10 px-3 text-xs font-semibold"
          >
            Cierre semanal
          </Link>
          <Link
            href={`/rrhh/asistencia/planilla${sitio?.proyecto_id ? `?proyecto_id=${encodeURIComponent(sitio.proyecto_id)}` : ''}`}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-white/10 px-3 text-xs font-semibold"
          >
            Planilla semanal
          </Link>
          <Link
            href={`/rrhh/asistencia/facial${sitio?.proyecto_id ? `?proyecto_id=${encodeURIComponent(sitio.proyecto_id)}` : ''}`}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-white/10 px-3 text-xs font-semibold"
          >
            Asistencia facial
          </Link>
        </div>

        {cargando ? <p className="mt-6 text-sm text-zinc-500">Cargando cuadrilla…</p> : null}
        {error ? <p className="mt-4 text-sm text-rose-300">{error}</p> : null}

        {!offline.online ? (
          <p data-testid="asistencia-offline-aviso" className="mt-3 rounded-xl border border-amber-500/30 bg-amber-950/40 px-3 py-2 text-[12px] text-amber-100">
            Sin señal: las marcas quedan en este teléfono y se envían al volver la red.
          </p>
        ) : null}

        <ul className="mt-4 space-y-2">
          {trabajadores.map((t) => {
            const est = marcaLocal(t);
            const abierto = expandido === t.id;
            return (
              <li key={t.id} className="rounded-2xl border border-white/[0.06] bg-white/[0.03] p-3">
                <button type="button" className="w-full text-left" onClick={() => setExpandido(abierto ? null : t.id)}>
                  <p className="font-semibold">{t.nombre}</p>
                  <p className="text-[11px] text-zinc-500">
                    {t.cedula} · {t.oficio || '—'}
                  </p>
                  {est ? (
                    <span className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${COLOR_ESTADO_ASISTENCIA[est]}`}>
                      {ETIQUETA_ESTADO_ASISTENCIA[est]}
                    </span>
                  ) : (
                    <span className="mt-1 inline-block text-[10px] text-zinc-600">Sin marcar</span>
                  )}
                </button>
                <div className="mt-2 flex flex-wrap gap-1">
                  {ESTADOS_ASISTENCIA.map((e) => (
                    <button
                      key={e}
                      type="button"
                      onClick={() => marcar(t, e)}
                      className={`rounded-full border px-2 py-1 text-[10px] font-semibold ${
                        est === e ? COLOR_ESTADO_ASISTENCIA[e] : 'border-white/10 text-zinc-400'
                      }`}
                    >
                      {ETIQUETA_ESTADO_ASISTENCIA[e]}
                    </button>
                  ))}
                </div>
                {abierto ? (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <label className="text-[10px] text-zinc-500">
                      Entrada
                      <input
                        type="time"
                        className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-xs"
                        onBlur={(e) => {
                          if (!e.target.value || !est) return;
                          marcar(t, est, { primera_entrada: `${fecha}T${e.target.value}:00` });
                        }}
                      />
                    </label>
                    <label className="text-[10px] text-zinc-500">
                      Salida
                      <input
                        type="time"
                        className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-xs"
                        onBlur={(e) => {
                          if (!e.target.value || !est) return;
                          marcar(t, est, { ultima_salida: `${fecha}T${e.target.value}:00` });
                        }}
                      />
                    </label>
                    <label className="text-[10px] text-zinc-500">
                      Horas extra
                      <input
                        inputMode="decimal"
                        className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-xs"
                        defaultValue={t.marca?.horas_extra ?? 0}
                        onBlur={(e) => {
                          if (!est) return;
                          marcar(t, est, { horas_extra: Number(e.target.value) || 0 });
                        }}
                      />
                    </label>
                    <label className="flex items-end gap-2 text-[11px] text-zinc-300">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={Boolean(t.marca?.nocturno)}
                        onChange={(e) => {
                          if (!est) return;
                          marcar(t, est, { nocturno: e.target.checked });
                        }}
                      />
                      Nocturno
                    </label>
                    <label className="col-span-2 text-[10px] text-zinc-500">
                      Nota
                      <input
                        className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-xs"
                        defaultValue={t.marca?.nota ?? ''}
                        onBlur={(e) => {
                          if (!est) return;
                          marcar(t, est, { nota: e.target.value });
                        }}
                      />
                    </label>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>

        {offline.queue.length > 0 ? (
          <ul className="mt-4 space-y-1 text-[11px] text-zinc-400">
            {offline.queue.map((q) => (
              <li key={q.client_uuid}>
                {q.status === 'error' ? (
                  <button type="button" className="text-rose-300 underline" onClick={() => void offline.retry(q.client_uuid)}>
                    Reintentar {q.error}
                  </button>
                ) : (
                  <span>Pendiente {q.estado}</span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
