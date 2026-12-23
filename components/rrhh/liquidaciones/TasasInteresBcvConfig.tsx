'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiUrl } from '@/lib/http/apiUrl';

type Tasa = {
  id: string;
  anio: number;
  mes: number;
  tasa_activa: number | null;
  tasa_promedio: number;
  fuente: string | null;
  notas: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ResultadoBcv = {
  ok: boolean;
  insertadas: number;
  actualizadas: number;
  sin_cambios: number;
  manuales_respetadas: number;
  ultima_publicada: { anio: number; mes: number; tasa_promedio: number; tasa_activa: number | null } | null;
  mes_esperado: { anio: number; mes: number };
  mes_esperado_publicado: boolean;
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const input = 'w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-zinc-100';
const label = 'block text-[11px] font-semibold uppercase tracking-wide text-zinc-500';
const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

/** Tasas BCV de intereses sobre prestaciones sociales, por mes (agregar, editar, eliminar). */
export default function TasasInteresBcvConfig() {
  const ahora = new Date();
  const [tasas, setTasas] = useState<Tasa[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [anio, setAnio] = useState(String(ahora.getFullYear()));
  const [mes, setMes] = useState(String(ahora.getMonth() + 1));
  const [promedio, setPromedio] = useState('');
  const [activa, setActiva] = useState('');
  const [actualizandoBcv, setActualizandoBcv] = useState(false);

  const actualizarDesdeBcv = async () => {
    setError(null);
    setAviso(null);
    setActualizandoBcv(true);
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/tasas-interes/actualizar-bcv'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const j = (await r.json()) as ResultadoBcv & { error?: string };
      if (!r.ok) throw new Error(j.error ?? 'No se pudo actualizar desde el BCV');
      const partes = [
        'BCV actualizado: ' + j.insertadas + ' meses nuevos',
        j.actualizadas + ' corregidos',
        j.sin_cambios + ' sin cambios',
      ];
      let msg = partes.join(', ') + '.';
      if (j.manuales_respetadas > 0) {
        msg += ' ' + j.manuales_respetadas + ' tasa(s) cargadas a mano difieren del BCV y se dejaron como estaban.';
      }
      if (j.ultima_publicada) {
        msg +=
          ' Última publicada por el BCV: ' +
          MESES[j.ultima_publicada.mes - 1] +
          ' ' +
          j.ultima_publicada.anio +
          ' (' +
          Number(j.ultima_publicada.tasa_promedio).toFixed(2) +
          ' %).';
      }
      if (!j.mes_esperado_publicado) {
        msg +=
          ' El BCV todavía no ha publicado ' + MESES[j.mes_esperado.mes - 1] + ' ' + j.mes_esperado.anio + '.';
      }
      setAviso(msg);
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setActualizandoBcv(false);
    }
  };

  const ultima = tasas.length
    ? [...tasas].sort((a, b) => b.anio - a.anio || b.mes - a.mes)[0]
    : null;
  const fechaUltima = ultima?.updated_at ?? ultima?.created_at ?? null;

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/tasas-interes'), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      setTasas(j.tasas ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const limpiar = () => {
    setEditId(null);
    setPromedio('');
    setActiva('');
  };

  const guardar = async () => {
    setError(null);
    setAviso(null);
    const r = await fetch(apiUrl('/api/rrhh/liquidaciones/tasas-interes'), {
      method: editId ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: editId, anio, mes, tasa_promedio: promedio, tasa_activa: activa }),
    });
    const j = await r.json();
    if (!r.ok) return setError(j.error ?? 'No se pudo guardar');
    setAviso('Tasa guardada.');
    limpiar();
    await cargar();
  };

  const eliminar = async (t: Tasa) => {
    if (!window.confirm('¿Eliminar la tasa de ' + MESES[t.mes - 1] + ' ' + t.anio + '?')) return;
    const r = await fetch(apiUrl('/api/rrhh/liquidaciones/tasas-interes?id=' + t.id), { method: 'DELETE' });
    const j = await r.json();
    if (!r.ok) return setError(j.error ?? 'No se pudo eliminar');
    if (editId === t.id) limpiar();
    await cargar();
  };

  const editar = (t: Tasa) => {
    setEditId(t.id);
    setAnio(String(t.anio));
    setMes(String(t.mes));
    setPromedio(String(t.tasa_promedio));
    setActiva(t.tasa_activa != null ? String(t.tasa_activa) : '');
  };

  return (
    <section className={card + ' mb-3'} data-config-tasas-bcv>
      <p className={label}>Tasas de interés del BCV sobre prestaciones sociales (por mes)</p>
      <p className="mt-1 text-xs text-zinc-400">
        Cargue cada mes la tasa promedio entre la activa y la pasiva que publica el BCV para las prestaciones sociales
        (porcentaje anual). Los intereses de las prestaciones (LOTTT y convención) usan la tasa del mes que
        corresponde. Si falta un mes, se usa la última tasa anterior cargada; si no hay ninguna, la tasa fija de los
        parámetros (0 % mientras no se cargue).
      </p>
      <p className="mt-1 text-xs text-zinc-400">
        El sistema descarga la tabla oficial del BCV todos los días y carga los meses nuevos cuando se publican. También
        puede usar el botón para actualizar ahora. La carga manual sigue disponible como respaldo.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2">
        <button
          type="button"
          onClick={() => void actualizarDesdeBcv()}
          disabled={actualizandoBcv}
          className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
          data-actualizar-tasas-bcv
        >
          {actualizandoBcv ? 'Consultando el BCV…' : 'Actualizar desde BCV'}
        </button>
        <span className="text-xs text-zinc-300" data-ultima-tasa-bcv>
          {ultima ? (
            <>
              Última tasa cargada: <b>{MESES[ultima.mes - 1]} {ultima.anio}</b> — promedio{' '}
              {Number(ultima.tasa_promedio).toFixed(2)} %
              {ultima.tasa_activa != null ? ', activa ' + Number(ultima.tasa_activa).toFixed(2) + ' %' : ''}
              {fechaUltima
                ? ' · guardada el ' +
                  new Date(fechaUltima).toLocaleString('es-VE', { timeZone: 'America/Caracas' })
                : ''}
              {ultima.fuente ? ' · ' + ultima.fuente : ''}
            </>
          ) : (
            'Aún no hay tasas cargadas. Pulse «Actualizar desde BCV» para cargar el histórico.'
          )}
        </span>
      </div>
      {error ? <p className="mt-2 rounded-lg bg-red-950/50 px-3 py-2 text-xs text-red-300">{error}</p> : null}
      {aviso ? <p className="mt-2 rounded-lg bg-emerald-950/50 px-3 py-2 text-xs text-emerald-300">{aviso}</p> : null}

      <div className="mt-3 grid gap-3 sm:grid-cols-4">
        <div>
          <span className={label}>Año</span>
          <input type="number" className={input} value={anio} onChange={(e) => setAnio(e.target.value)} />
        </div>
        <div>
          <span className={label}>Mes</span>
          <select className={input} value={mes} onChange={(e) => setMes(e.target.value)}>
            {MESES.map((m, i) => (
              <option key={m} value={String(i + 1)}>{m}</option>
            ))}
          </select>
        </div>
        <div>
          <span className={label}>Tasa promedio (% anual)</span>
          <input
            type="text"
            inputMode="decimal"
            className={input}
            placeholder="Ej. 24,50"
            value={promedio}
            onChange={(e) => setPromedio(e.target.value)}
          />
        </div>
        <div>
          <span className={label}>Tasa activa (% anual, opcional)</span>
          <input
            type="text"
            inputMode="decimal"
            className={input}
            value={activa}
            onChange={(e) => setActiva(e.target.value)}
          />
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => void guardar()}
          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
        >
          {editId ? 'Actualizar tasa' : 'Agregar tasa'}
        </button>
        {editId ? (
          <button type="button" onClick={limpiar} className="rounded-xl border border-white/10 px-4 py-2 text-xs">
            Cancelar edición
          </button>
        ) : null}
      </div>

      <table className="mt-4 w-full text-xs">
        <thead>
          <tr className="text-left text-[10px] uppercase text-zinc-500">
            <th className="py-1">Año</th>
            <th className="py-1">Mes</th>
            <th className="py-1 text-right">Promedio</th>
            <th className="py-1 text-right">Activa</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tasas.length === 0 ? (
            <tr>
              <td colSpan={5} className="py-2 text-zinc-500">Aún no hay tasas cargadas.</td>
            </tr>
          ) : null}
          {tasas.map((t) => (
            <tr key={t.id} className="border-t border-white/5">
              <td className="py-1.5">{t.anio}</td>
              <td className="py-1.5">{MESES[t.mes - 1]}</td>
              <td className="py-1.5 text-right">{Number(t.tasa_promedio).toFixed(2)} %</td>
              <td className="py-1.5 text-right">{t.tasa_activa != null ? Number(t.tasa_activa).toFixed(2) + ' %' : '—'}</td>
              <td className="py-1.5 text-right">
                <button type="button" className="text-sky-300 underline" onClick={() => editar(t)}>Editar</button>
                <button type="button" className="ml-3 text-red-300 underline" onClick={() => void eliminar(t)}>Eliminar</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
