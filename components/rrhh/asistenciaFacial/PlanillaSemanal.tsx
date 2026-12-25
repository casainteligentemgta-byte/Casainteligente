'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';

type Celda = {
  fecha: string;
  estado: 'presente' | 'ausente' | 'permiso' | 'reposo' | 'falta_injustificada';
  tipo_dia: 'laborable' | 'sabado' | 'domingo' | 'feriado';
  horas_normales: number;
  horas_extra: number;
  horas_trabajadas: number;
  incompleto: boolean;
  revisar: boolean;
  editado: boolean;
  nota: string | null;
  primera_entrada: string | null;
  ultima_salida: string | null;
};
type Fila = {
  id: string;
  nombre: string;
  cedula: string;
  dias: Celda[];
  resumen: {
    dias_laborados: number;
    faltas: number;
    horas_extra: number;
    sabados_trabajados: number;
    domingos_trabajados: number;
    dias_feriado_trabajados: number;
  };
};
type Datos = {
  sitio: { proyecto_id: string; obra_nombre: string | null; proyecto_nombre: string | null };
  planilla: { estado: 'borrador' | 'aprobada'; aprobada_at: string | null };
  semana_inicio: string;
  semana_fin: string;
  fechas: string[];
  feriados: Array<{ fecha: string; nombre: string }>;
  trabajadores: Fila[];
  revisiones: Array<{ id: string; empleado_id: string | null; tipo: string; marcado_en: string; metodo: string; motivo_revision: string | null; foto_url: string | null }>;
  auditoria: Array<{ id: string; accion: string; fecha: string | null; created_at: string; motivo: string | null }>;
};

const DOW = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const ESTADOS: Array<[Celda['estado'], string]> = [
  ['presente', 'Presente'],
  ['falta_injustificada', 'Falta'],
  ['permiso', 'Permiso'],
  ['reposo', 'Reposo'],
  ['ausente', 'Ausente'],
];

function dow(f: string) {
  const [y, m, d] = f.split('-').map(Number);
  return DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
function hora(iso: string | null) {
  if (!iso) return '';
  return new Date(new Date(iso).getTime() - 240 * 60_000).toISOString().slice(11, 16);
}
function mover(semana: string, dias: number) {
  const [y, m, d] = semana.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

export default function PlanillaSemanal({ proyectoIdInicial }: { proyectoIdInicial?: string }) {
  const [sitios, setSitios] = useState<Array<{ proyecto_id: string; nombre: string }>>([]);
  const [proyectoId, setProyectoId] = useState(proyectoIdInicial ?? '');
  const [semana, setSemana] = useState(() => lunesDeSemanaIso(new Date(Date.now() - 240 * 60_000).toISOString().slice(0, 10)));
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [celda, setCelda] = useState<{ fila: Fila; c: Celda } | null>(null);

  useEffect(() => {
    fetch('/api/rrhh/asistencia-facial/sitios', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => {
        setSitios(j.sitios ?? []);
        if (!proyectoId && j.sitios?.[0]) setProyectoId(j.sitios[0].proyecto_id);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cargar = useCallback(async () => {
    if (!proyectoId) return;
    setError(null);
    const res = await fetch(`/api/rrhh/asistencia-facial/planilla?proyecto_id=${encodeURIComponent(proyectoId)}&semana=${semana}`, { credentials: 'include' });
    const j = await res.json();
    if (!res.ok) {
      setError(j.hint || j.error || 'No se pudo cargar la planilla');
      return;
    }
    setDatos(j as Datos);
  }, [proyectoId, semana]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const aprobada = datos?.planilla.estado === 'aprobada';

  const cambiarEstado = async (accion: 'aprobar' | 'reabrir', forzar = false) => {
    setAviso(null);
    const res = await fetch('/api/rrhh/asistencia-facial/planilla/estado', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proyecto_id: proyectoId, semana, accion, forzar }),
    });
    const j = await res.json();
    if (res.status === 409 && accion === 'aprobar') {
      if (window.confirm(`${j.error}\n\n¿Aprobar de todos modos?`)) return cambiarEstado('aprobar', true);
      return;
    }
    if (!res.ok) {
      setAviso(j.hint || j.error || 'Error');
      return;
    }
    setAviso(accion === 'aprobar' ? 'Planilla aprobada y enviada a la nómina semanal.' : 'Planilla reabierta.');
    await cargar();
  };

  const revisar = async (id: string, revision: 'aprobado' | 'rechazado') => {
    await fetch(`/api/rrhh/asistencia-facial/marcajes/${id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision }),
    });
    await cargar();
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-8">
      <div className="mx-auto max-w-7xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Planilla semanal de asistencia</h1>
            <p className="text-sm text-zinc-400">Se llena con las marcaciones del kiosco y de las terminales. RRHH corrige excepciones y aprueba el viernes.</p>
          </div>
          <Link href={`/rrhh/asistencia/facial?proyecto_id=${proyectoId}`} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm">
            Kioscos y rostros
          </Link>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Obra
            <select value={proyectoId} onChange={(e) => setProyectoId(e.target.value)} className="mt-1 block rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2">
              {sitios.map((s) => (
                <option key={s.proyecto_id} value={s.proyecto_id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => setSemana(mover(semana, -7))} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm">
            ← Semana anterior
          </button>
          <span className="text-sm">
            {datos ? `${datos.semana_inicio} al ${datos.semana_fin}` : semana}
          </span>
          <button onClick={() => setSemana(mover(semana, 7))} className="rounded-lg border border-zinc-700 px-3 py-2 text-sm">
            Semana siguiente →
          </button>
          {datos ? (
            <span className={`rounded-full px-3 py-1 text-xs ${aprobada ? 'bg-emerald-800' : 'bg-amber-800'}`}>
              {aprobada ? 'Aprobada' : 'Borrador'}
            </span>
          ) : null}
          {datos && !aprobada ? (
            <button onClick={() => void cambiarEstado('aprobar')} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold">
              Aprobar planilla
            </button>
          ) : null}
          {datos && aprobada ? (
            <button onClick={() => void cambiarEstado('reabrir')} className="rounded-lg border border-zinc-600 px-4 py-2 text-sm">
              Reabrir
            </button>
          ) : null}
        </div>
        {error ? <p className="text-rose-400">{error}</p> : null}
        {aviso ? <p className="text-emerald-300">{aviso}</p> : null}
        {datos?.feriados.length ? (
          <p className="text-xs text-zinc-400">Feriados: {datos.feriados.map((f) => `${f.fecha} ${f.nombre}`).join(' · ')}</p>
        ) : null}

        {datos ? (
          <div className="overflow-x-auto rounded-xl border border-zinc-800">
            <table className="min-w-full text-sm">
              <thead className="bg-zinc-900 text-zinc-400">
                <tr>
                  <th className="px-3 py-2 text-left">Trabajador</th>
                  {datos.fechas.map((f) => (
                    <th key={f} className="px-2 py-2 text-center">
                      {dow(f)}
                      <span className="block text-xs">{f.slice(5)}</span>
                    </th>
                  ))}
                  <th className="px-2 py-2">Días</th>
                  <th className="px-2 py-2">Faltas</th>
                  <th className="px-2 py-2">H. extra</th>
                  <th className="px-2 py-2">Sáb</th>
                  <th className="px-2 py-2">Dom</th>
                  <th className="px-2 py-2">Fer</th>
                </tr>
              </thead>
              <tbody>
                {datos.trabajadores.map((t) => (
                  <tr key={t.id} className="border-t border-zinc-800">
                    <td className="px-3 py-2">
                      {t.nombre}
                      <span className="block text-xs text-zinc-500">{t.cedula}</span>
                    </td>
                    {t.dias.map((c) => (
                      <td key={c.fecha} className="px-1 py-1 text-center">
                        <button
                          disabled={aprobada}
                          onClick={() => setCelda({ fila: t, c })}
                          className={`w-full rounded px-1 py-1 text-xs ${
                            c.estado === 'presente'
                              ? 'bg-emerald-900/50'
                              : c.estado === 'falta_injustificada'
                                ? 'bg-rose-900/50'
                                : c.estado === 'permiso' || c.estado === 'reposo'
                                  ? 'bg-sky-900/40'
                                  : 'bg-zinc-900'
                          } ${c.incompleto || c.revisar ? 'ring-1 ring-amber-400' : ''}`}
                          title={`${hora(c.primera_entrada)} – ${hora(c.ultima_salida)}`}
                        >
                          {c.estado === 'presente' ? 'P' : c.estado === 'falta_injustificada' ? 'F' : c.estado === 'permiso' ? 'Pe' : c.estado === 'reposo' ? 'R' : '·'}
                          {c.horas_extra > 0 ? <span className="block text-amber-300">+{c.horas_extra}h</span> : null}
                          {c.tipo_dia !== 'laborable' && c.estado === 'presente' ? <span className="block text-sky-300">{c.tipo_dia === 'feriado' ? 'Fer' : c.tipo_dia === 'sabado' ? 'Sáb' : 'Dom'}</span> : null}
                          {c.editado ? <span className="block text-[10px] text-zinc-400">editado</span> : null}
                        </button>
                      </td>
                    ))}
                    <td className="px-2 py-2 text-center">{t.resumen.dias_laborados}</td>
                    <td className="px-2 py-2 text-center">{t.resumen.faltas}</td>
                    <td className="px-2 py-2 text-center">{t.resumen.horas_extra}</td>
                    <td className="px-2 py-2 text-center">{t.resumen.sabados_trabajados}</td>
                    <td className="px-2 py-2 text-center">{t.resumen.domingos_trabajados}</td>
                    <td className="px-2 py-2 text-center">{t.resumen.dias_feriado_trabajados}</td>
                  </tr>
                ))}
                {!datos.trabajadores.length ? (
                  <tr>
                    <td colSpan={14} className="px-3 py-4 text-center text-zinc-500">
                      No hay trabajadores activos en esta obra.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : null}

        {datos?.revisiones.length ? (
          <section className="rounded-xl border border-amber-800 p-4">
            <h2 className="font-semibold">Marcaciones pendientes de revisión</h2>
            <ul className="mt-2 space-y-2">
              {datos.revisiones.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 text-sm">
                  {m.foto_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.foto_url} alt="Captura" className="h-16 rounded" />
                  ) : null}
                  <span>
                    {new Date(m.marcado_en).toLocaleString('es-VE')} · {m.tipo} · {m.metodo}
                    <span className="block text-xs text-zinc-400">{m.motivo_revision}</span>
                  </span>
                  <button onClick={() => void revisar(m.id, 'aprobado')} className="rounded border border-emerald-600 px-3 py-1">
                    Aprobar
                  </button>
                  <button onClick={() => void revisar(m.id, 'rechazado')} className="rounded border border-rose-600 px-3 py-1">
                    Rechazar
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {datos?.auditoria.length ? (
          <section className="text-xs text-zinc-400">
            <h2 className="font-semibold text-zinc-300">Historial de cambios</h2>
            <ul>
              {datos.auditoria.map((a) => (
                <li key={a.id}>
                  {new Date(a.created_at).toLocaleString('es-VE')} · {a.accion}
                  {a.fecha ? ` · ${a.fecha}` : ''}
                  {a.motivo ? ` · ${a.motivo}` : ''}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      {celda ? (
        <EditorCelda
          fila={celda.fila}
          c={celda.c}
          proyectoId={proyectoId}
          onClose={() => setCelda(null)}
          onSaved={async () => {
            setCelda(null);
            await cargar();
          }}
        />
      ) : null}
    </main>
  );
}

function EditorCelda({
  fila,
  c,
  proyectoId,
  onClose,
  onSaved,
}: {
  fila: Fila;
  c: Celda;
  proyectoId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [estado, setEstado] = useState(c.estado);
  const [he, setHe] = useState(String(c.horas_extra));
  const [hn, setHn] = useState(String(c.horas_normales));
  const [nota, setNota] = useState(c.nota ?? '');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const guardar = async () => {
    const res = await fetch('/api/rrhh/asistencia-facial/planilla', {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        proyecto_id: proyectoId,
        empleado_id: fila.id,
        fecha: c.fecha,
        estado,
        horas_extra: Number(he) || 0,
        horas_normales: Number(hn) || 0,
        nota,
        motivo,
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      setError(j.error || 'Error');
      return;
    }
    await onSaved();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md space-y-3 rounded-xl border border-zinc-700 bg-zinc-900 p-4">
        <h2 className="font-semibold">
          {fila.nombre} · {c.fecha}
        </h2>
        <p className="text-xs text-zinc-400">
          Entrada {hora(c.primera_entrada) || '—'} · Salida {hora(c.ultima_salida) || '—'} · Trabajadas {c.horas_trabajadas} h
          {c.incompleto ? ' · marcación incompleta' : ''}
        </p>
        <label className="block text-sm">
          Estado
          <select value={estado} onChange={(e) => setEstado(e.target.value as Celda['estado'])} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-2">
            {ESTADOS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            Horas normales
            <input value={hn} onChange={(e) => setHn(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-2" />
          </label>
          <label className="text-sm">
            Horas extra
            <input value={he} onChange={(e) => setHe(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-2" />
          </label>
        </div>
        <label className="block text-sm">
          Nota
          <input value={nota} onChange={(e) => setNota(e.target.value)} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-2" />
        </label>
        <label className="block text-sm">
          Motivo del cambio
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} className="mt-1 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-2" />
        </label>
        {error ? <p className="text-sm text-rose-400">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded border border-zinc-600 px-3 py-2 text-sm">
            Cancelar
          </button>
          <button onClick={() => void guardar()} className="rounded bg-emerald-600 px-3 py-2 text-sm">
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}
