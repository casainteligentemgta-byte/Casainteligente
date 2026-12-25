'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import DispositivosAsistencia from '@/components/rrhh/asistenciaFacial/DispositivosAsistencia';

type Fuente = 'lottt' | 'lottt_bancarios' | 'personalizada';
type Entidad = { id: string; nombre: string };
type Obra = { proyecto_id: string; nombre: string; entidad_id: string | null };
type Feriado = { fecha: string; nombre: string; activo?: boolean };

const OPCIONES: Array<{ valor: Fuente; titulo: string; detalle: string }> = [
  { valor: 'lottt', titulo: 'Solo LOTTT (art. 184)', detalle: 'Los feriados nacionales de la Ley Orgánica del Trabajo.' },
  { valor: 'lottt_bancarios', titulo: 'LOTTT + bancarios (SUDEBAN)', detalle: 'Además, los feriados del calendario bancario, como Reyes, San José o Corpus.' },
  { valor: 'personalizada', titulo: 'Lista propia (convención)', detalle: 'La entidad o su convención define sus propios feriados.' },
];

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function diaSemana(fecha: string): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '';
}

function fechaCorta(fecha: string): string {
  const [, m, d] = fecha.split('-');
  return d + '/' + m;
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as { hint?: string; error?: string }).hint || (j as { error?: string }).error || 'Error');
  return j as T;
}

export default function FeriadosConfig({ entidadInicial }: { entidadInicial?: string | null }) {
  const anioActual = new Date().getFullYear();
  const [entidades, setEntidades] = useState<Entidad[]>([]);
  const [obras, setObras] = useState<Obra[]>([]);
  const [entidadId, setEntidadId] = useState('');
  const [fuente, setFuente] = useState<Fuente>('lottt');
  const [aplicados, setAplicados] = useState<Feriado[]>([]);
  const [propia, setPropia] = useState<Feriado[]>([]);
  const [anio, setAnio] = useState(anioActual);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);

  const [nuevaFecha, setNuevaFecha] = useState('');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [editando, setEditando] = useState<string | null>(null);

  const [obraId, setObraId] = useState('');
  const [extraDescanso, setExtraDescanso] = useState(true);
  const [cargandoObra, setCargandoObra] = useState(false);

  useEffect(() => {
    api<{ entidades?: Entidad[]; obras?: Obra[] }>('/api/rrhh/asistencia-facial/feriados')
      .then((j) => {
        const ents = j.entidades ?? [];
        setEntidades(ents);
        setObras(j.obras ?? []);
        const q = entidadInicial || new URLSearchParams(window.location.search).get('entidad_id');
        setEntidadId(q && ents.some((e) => e.id === q) ? q : ents[0]?.id || '');
      })
      .catch((e) => setError(e.message))
      .finally(() => setCargando(false));
  }, [entidadInicial]);

  const cargarEntidad = useCallback(async (id: string) => {
    if (!id) return;
    setError(null);
    try {
      const j = await api<{ fuente?: Fuente; aplicados?: Feriado[]; lista_propia?: Feriado[] }>(
        '/api/rrhh/asistencia-facial/feriados?entidad_id=' + encodeURIComponent(id),
      );
      setFuente(j.fuente ?? 'lottt');
      setAplicados(j.aplicados ?? []);
      setPropia(j.lista_propia ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
  }, []);

  useEffect(() => {
    setAviso(null);
    setEditando(null);
    void cargarEntidad(entidadId);
  }, [entidadId, cargarEntidad]);

  const obrasEntidad = useMemo(() => obras.filter((o) => o.entidad_id === entidadId), [obras, entidadId]);

  useEffect(() => {
    setObraId((prev) => (obrasEntidad.some((o) => o.proyecto_id === prev) ? prev : obrasEntidad[0]?.proyecto_id || ''));
  }, [obrasEntidad]);

  useEffect(() => {
    if (!obraId) return;
    setCargandoObra(true);
    api<{ config?: { extraEnDescansoFeriado?: boolean } }>(
      '/api/rrhh/asistencia-facial/config?proyecto_id=' + encodeURIComponent(obraId),
    )
      .then((j) => setExtraDescanso(j.config?.extraEnDescansoFeriado ?? true))
      .catch((e) => setError(e.message))
      .finally(() => setCargandoObra(false));
  }, [obraId]);

  async function guardarFuente(nueva: Fuente) {
    if (!entidadId || nueva === fuente) return;
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      const j = await api<{ fuente: Fuente; aplicados: Feriado[]; lista_propia: Feriado[] }>(
        '/api/rrhh/asistencia-facial/feriados',
        { method: 'PUT', body: JSON.stringify({ entidad_id: entidadId, fuente: nueva }) },
      );
      setFuente(j.fuente);
      setAplicados(j.aplicados ?? []);
      setPropia(j.lista_propia ?? []);
      setAviso('Fuente de feriados guardada.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setGuardando(false);
    }
  }

  async function accionPropia(body: Record<string, unknown>, mensaje: string) {
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      const j = await api<{ fuente: Fuente; aplicados: Feriado[]; lista_propia: Feriado[] }>(
        '/api/rrhh/asistencia-facial/feriados',
        { method: 'PUT', body: JSON.stringify({ entidad_id: entidadId, ...body }) },
      );
      setFuente(j.fuente);
      setAplicados(j.aplicados ?? []);
      setPropia(j.lista_propia ?? []);
      setAviso(mensaje);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
      return false;
    } finally {
      setGuardando(false);
    }
  }

  async function guardarFeriado(e: React.FormEvent) {
    e.preventDefault();
    if (!nuevaFecha || !nuevoNombre.trim()) {
      setError('Indique la fecha y el nombre del feriado.');
      return;
    }
    const ok = await accionPropia(
      { feriado: { fecha: nuevaFecha, nombre: nuevoNombre.trim(), fecha_original: editando ?? undefined } },
      editando ? 'Feriado actualizado.' : 'Feriado agregado.',
    );
    if (ok) {
      setNuevaFecha('');
      setNuevoNombre('');
      setEditando(null);
    }
  }

  async function guardarExtra(valor: boolean) {
    if (!obraId) return;
    setGuardando(true);
    setError(null);
    setAviso(null);
    try {
      const j = await api<{ config?: { extraEnDescansoFeriado?: boolean } }>('/api/rrhh/asistencia-facial/config', {
        method: 'PUT',
        body: JSON.stringify({ proyecto_id: obraId, extra_en_descanso_feriado: valor }),
      });
      setExtraDescanso(j.config?.extraEnDescansoFeriado ?? valor);
      setAviso('Configuración de la obra guardada.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setGuardando(false);
    }
  }

  const anios = useMemo(() => {
    const s = new Set<number>([anioActual - 1, anioActual, anioActual + 1]);
    for (const f of [...aplicados, ...propia]) s.add(Number(f.fecha.slice(0, 4)));
    return Array.from(s).sort((a, b) => a - b);
  }, [aplicados, propia, anioActual]);

  const aplicadosAnio = aplicados.filter((f) => f.fecha.startsWith(String(anio)));
  const propiaOrdenada = [...propia].sort((a, b) => a.fecha.localeCompare(b.fecha));

  return (
    <main className="min-h-screen bg-zinc-950 p-4 text-zinc-100 md:p-8">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Feriados y horas extra</h1>
            <p className="text-sm text-zinc-400">
              Qué feriados cuentan para la asistencia y la nómina de cada entidad, cómo se pagan las horas extra en días de descanso, y los dispositivos de asistencia de cada obra.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <a href="#dispositivos-asistencia" className="rounded-lg border border-emerald-700 px-3 py-2 text-emerald-300">
              Dispositivos de asistencia
            </a>
            <Link href="/rrhh/asistencia/facial" className="rounded-lg border border-zinc-700 px-3 py-2">
              Asistencia facial
            </Link>
            <Link href="/rrhh/asistencia" className="rounded-lg border border-zinc-700 px-3 py-2">
              Asistencia diaria
            </Link>
          </div>
        </div>

        {error ? <p className="rounded-lg border border-rose-700 bg-rose-950/40 px-3 py-2 text-sm text-rose-300">{error}</p> : null}
        {aviso ? <p className="rounded-lg border border-emerald-700 bg-emerald-950/40 px-3 py-2 text-sm text-emerald-300">{aviso}</p> : null}
        {cargando ? <p className="text-sm text-zinc-400">Cargando…</p> : null}

        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <label className="block text-sm">
            Entidad
            <select
              value={entidadId}
              onChange={(e) => setEntidadId(e.target.value)}
              className="mt-1 w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2"
            >
              {entidades.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </label>

          <fieldset className="space-y-2" disabled={!entidadId || guardando}>
            <legend className="text-sm font-semibold">Feriados que cuentan</legend>
            {OPCIONES.map((o) => (
              <label
                key={o.valor}
                className={
                  'flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2 ' +
                  (fuente === o.valor ? 'border-emerald-400 bg-emerald-900/20' : 'border-zinc-700')
                }
              >
                <input
                  type="radio"
                  name="fuente_feriados"
                  className="mt-1"
                  checked={fuente === o.valor}
                  onChange={() => void guardarFuente(o.valor)}
                />
                <span>
                  <span className="block text-sm font-medium">{o.titulo}</span>
                  <span className="block text-xs text-zinc-400">{o.detalle}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </section>

        {fuente === 'personalizada' ? (
          <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Lista propia de la entidad</h2>
              <button
                type="button"
                disabled={guardando}
                onClick={() => void accionPropia({ copiar_lottt: true }, 'Se copiaron los feriados de la LOTTT a la lista propia.')}
                className="rounded-lg border border-zinc-600 px-3 py-2 text-xs font-semibold disabled:opacity-50"
              >
                Copiar lista LOTTT
              </button>
            </div>
            {propia.length === 0 ? (
              <p className="text-xs text-amber-300">
                La lista propia está vacía, así que por ahora se aplican los feriados de la LOTTT. Copie la lista LOTTT o agregue fechas.
              </p>
            ) : null}

            <form onSubmit={(e) => void guardarFeriado(e)} className="flex flex-wrap items-end gap-2">
              <label className="text-xs">
                Fecha
                <input
                  type="date"
                  value={nuevaFecha}
                  onChange={(e) => setNuevaFecha(e.target.value)}
                  className="mt-1 block rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
                />
              </label>
              <label className="min-w-[200px] flex-1 text-xs">
                Nombre
                <input
                  type="text"
                  value={nuevoNombre}
                  maxLength={120}
                  onChange={(e) => setNuevoNombre(e.target.value)}
                  placeholder="Ej. Día de la entidad"
                  className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={guardando}
                className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold disabled:opacity-50"
              >
                {editando ? 'Guardar cambios' : 'Agregar'}
              </button>
              {editando ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditando(null);
                    setNuevaFecha('');
                    setNuevoNombre('');
                  }}
                  className="rounded-lg border border-zinc-600 px-3 py-2 text-sm"
                >
                  Cancelar
                </button>
              ) : null}
            </form>

            <ul className="divide-y divide-zinc-800">
              {propiaOrdenada.map((f) => (
                <li key={f.fecha} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="font-medium">{fechaCorta(f.fecha)}/{f.fecha.slice(0, 4)}</span>{' '}
                    <span className="text-zinc-400">({diaSemana(f.fecha)})</span> · {f.nombre}
                    {f.activo === false ? <span className="ml-2 text-xs text-zinc-500">(inactivo)</span> : null}
                  </span>
                  <span className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditando(f.fecha);
                        setNuevaFecha(f.fecha);
                        setNuevoNombre(f.nombre);
                      }}
                      className="rounded-md border border-zinc-600 px-2 py-1 text-xs"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={guardando}
                      onClick={() => {
                        if (window.confirm('¿Borrar el feriado ' + f.nombre + ' (' + f.fecha + ')?')) {
                          void accionPropia({ eliminar_fecha: f.fecha }, 'Feriado borrado.');
                        }
                      }}
                      className="rounded-md border border-rose-700 px-2 py-1 text-xs text-rose-300 disabled:opacity-50"
                    >
                      Borrar
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Feriados que se aplican</h2>
            <label className="text-xs">
              Año{' '}
              <select
                value={anio}
                onChange={(e) => setAnio(Number(e.target.value))}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1"
              >
                {anios.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {aplicadosAnio.length === 0 ? (
            <p className="text-sm text-zinc-400">No hay feriados cargados para {anio}.</p>
          ) : (
            <ul className="grid gap-1 sm:grid-cols-2">
              {aplicadosAnio.map((f) => (
                <li key={f.fecha} className="rounded-lg border border-zinc-800 px-3 py-1.5 text-sm">
                  <span className="font-medium">{fechaCorta(f.fecha)}</span>{' '}
                  <span className="text-zinc-400">({diaSemana(f.fecha)})</span> · {f.nombre}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <h2 className="text-sm font-semibold">Horas extra en días de descanso, por obra</h2>
          {obrasEntidad.length === 0 ? (
            <p className="text-sm text-zinc-400">Esta entidad no tiene obras asignadas.</p>
          ) : (
            <>
              <label className="block text-sm">
                Obra
                <select
                  value={obraId}
                  onChange={(e) => setObraId(e.target.value)}
                  className="mt-1 w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2"
                >
                  {obrasEntidad.map((o) => (
                    <option key={o.proyecto_id} value={o.proyecto_id}>
                      {o.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={extraDescanso}
                  disabled={!obraId || guardando || cargandoObra}
                  onChange={(e) => void guardarExtra(e.target.checked)}
                />
                <span>
                  Horas sobre 8 en sábado, domingo o feriado se pagan como extra
                  <span className="block text-xs text-zinc-400">
                    Además del recargo del día de descanso o feriado trabajado. Activado por defecto.
                  </span>
                </span>
              </label>
            </>
          )}
        </section>

        {obraId ? (
          <DispositivosAsistencia
            proyectoId={obraId}
            obraNombre={obrasEntidad.find((o) => o.proyecto_id === obraId)?.nombre || ''}
          />
        ) : null}
      </div>
    </main>
  );
}
