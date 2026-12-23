'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { apiUrl } from '@/lib/http/apiUrl';
import TasasInteresBcvConfig from '@/components/rrhh/liquidaciones/TasasInteresBcvConfig';

type Modalidad = {
  id: string;
  entidad_id: string | null;
  nombre_empresa: string;
  modalidad: 'ley' | 'paquete' | 'convencion';
  prorrateo_ultimo_mes: boolean;
  vigencia_desde: string;
  notas: string | null;
};

type Legal = Record<string, unknown> & { vigencia_desde: string };

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const input = 'w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-zinc-100';
const label = 'block text-[11px] font-semibold uppercase tracking-wide text-zinc-500';

const CAMPOS: Array<[string, string]> = [
  ['vacaciones_dias_base', 'Vacaciones: días base (art. 190)'],
  ['vacaciones_dias_adicionales_por_anio', 'Vacaciones: días adicionales por año'],
  ['vacaciones_dias_adicionales_max', 'Vacaciones: máximo de días adicionales'],
  ['bono_vacacional_dias_base', 'Bono vacacional: días base (art. 192)'],
  ['bono_vacacional_dias_adicionales_por_anio', 'Bono vacacional: días adicionales por año'],
  ['bono_vacacional_dias_max', 'Bono vacacional: máximo de días'],
  ['utilidades_dias_anuales', 'Utilidades: días al año (mín. 30)'],
  ['dias_anio_alicuota', 'Días del año para alícuotas (360 / 365)'],
  ['prestaciones_dias_por_trimestre', 'Prestaciones: días por trimestre'],
  ['prestaciones_dias_adicionales_por_anio', 'Prestaciones: días adicionales por año'],
  ['prestaciones_dias_adicionales_max', 'Prestaciones: máximo días adicionales'],
  ['prestaciones_dias_por_mes_menos_3_meses', 'Prestaciones: días por mes si < 3 meses'],
  ['prestaciones_dias_retroactivo_por_anio', 'Prestaciones: días por año (retroactivo)'],
  ['prestaciones_tasa_interes_anual', 'Intereses prestaciones: tasa anual (0,12 = 12 %)'],
  ['paquete_dias_por_mes', 'Paquete: días de salario por mes (7 = una semana)'],
  ['cct_vacaciones_bono_dias_anuales', 'CCT construcción: vacaciones + bono vacacional (días de salario al año)'],
  ['cct_vacaciones_dias_disfrute', 'CCT construcción: días hábiles de disfrute de vacaciones'],
  ['cct_utilidades_dias_anuales', 'CCT construcción: utilidades (días al año)'],
  ['cct_fraccion_dias_minimos', 'CCT construcción: días del mes que cuentan como mes completo'],
  ['cct_prestaciones_dias_por_mes', 'CCT construcción: días de prestaciones por mes'],
  ['cct_bono_vacacional_dias_alicuota', 'CCT construcción: días de bono vacacional para la alícuota'],
];

const nombreMod = (m: string) => (m === 'paquete' ? 'Paquete' : m === 'convencion' ? 'Convención' : 'Ley (LOTTT)');

export default function LiquidacionConfigClient() {
  const [modalidades, setModalidades] = useState<Modalidad[]>([]);
  const [entidades, setEntidades] = useState<Array<{ id: string; nombre: string }>>([]);
  const [legales, setLegales] = useState<Legal[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [editId, setEditId] = useState<string | null>(null);
  const [entidadId, setEntidadId] = useState('');
  const [nombre, setNombre] = useState('');
  const [modalidad, setModalidad] = useState<'ley' | 'paquete' | 'convencion'>('paquete');
  const [prorrateo, setProrrateo] = useState(false);
  const [vigencia, setVigencia] = useState(new Date().toISOString().slice(0, 10));

  const [legal, setLegal] = useState<Record<string, string>>({});
  const [legalVigencia, setLegalVigencia] = useState('2026-01-01');
  const [anticipar, setAnticipar] = useState(true);

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/config'), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      setModalidades(j.modalidades ?? []);
      setEntidades(j.entidades ?? []);
      const ls = (j.legales ?? []) as Legal[];
      setLegales(ls);
      const actual = ls[0] ?? (j.config as Legal);
      if (actual) {
        const o: Record<string, string> = {};
        for (const [k] of CAMPOS) o[k] = actual[k] != null ? String(actual[k]) : '';
        setLegal(o);
        setLegalVigencia(String(actual.vigencia_desde ?? '2026-01-01').slice(0, 10));
        setAnticipar(actual.prestaciones_anticipar_trimestre_iniciado !== false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const guardarModalidad = async () => {
    setError(null);
    setAviso(null);
    const r = await fetch(apiUrl('/api/rrhh/liquidaciones/config'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: editId,
        entidad_id: entidadId || null,
        nombre_empresa: nombre,
        modalidad,
        prorrateo_ultimo_mes: prorrateo,
        vigencia_desde: vigencia,
      }),
    });
    const j = await r.json();
    if (!r.ok) return setError(j.error ?? 'No se pudo guardar');
    setAviso('Modalidad guardada.');
    setEditId(null);
    setNombre('');
    setEntidadId('');
    await cargar();
  };

  const guardarLegal = async () => {
    setError(null);
    setAviso(null);
    const r = await fetch(apiUrl('/api/rrhh/liquidaciones/config'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...legal, vigencia_desde: legalVigencia, prestaciones_anticipar_trimestre_iniciado: anticipar }),
    });
    const j = await r.json();
    if (!r.ok) return setError(j.error ?? 'No se pudo guardar');
    setAviso('Parámetros legales guardados.');
    await cargar();
  };

  const editar = (m: Modalidad) => {
    setEditId(m.id);
    setEntidadId(m.entidad_id ?? '');
    setNombre(m.nombre_empresa);
    setModalidad(m.modalidad);
    setProrrateo(m.prorrateo_ultimo_mes);
    setVigencia(m.vigencia_desde.slice(0, 10));
  };

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-4xl">
        <RrhhSubnavEnlaces className="mb-4" />
        <Link href="/rrhh/liquidaciones" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
          <ArrowLeft className="h-3.5 w-3.5" /> Liquidaciones
        </Link>
        <h1 className="mb-4 text-xl font-bold">Configuración de liquidaciones</h1>
        {error ? <p className="mb-3 rounded-lg bg-red-950/50 px-3 py-2 text-xs text-red-300">{error}</p> : null}
        {aviso ? <p className="mb-3 rounded-lg bg-emerald-950/50 px-3 py-2 text-xs text-emerald-300">{aviso}</p> : null}

        <section className={card + ' mb-3'}>
          <p className={label}>Respaldo por empresa (opcional)</p>
          <p className="mt-1 text-xs text-zinc-400">
            La forma de cobro (paquete o convención colectiva de la construcción) se selecciona en la ficha de cada
            obrero. Lo que se configure aquí solo se usa como respaldo cuando el obrero no tiene selección en su
            ficha; si tampoco hay respaldo, el obrero cobra por paquete y el personal de oficina por la LOTTT. El
            prorrateo del último mes no se toma de la empresa: se selecciona en la ficha del obrero o en cada
            liquidación, y por defecto el mes incompleto no se paga.
          </p>
          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase text-zinc-500">
                <th className="py-1">Empresa</th>
                <th className="py-1">Enlace</th>
                <th className="py-1">Respaldo</th>
                <th className="py-1" />
                <th className="py-1">Vigencia</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {modalidades.map((m) => (
                <tr key={m.id} className="border-t border-white/5">
                  <td className="py-1.5">{m.nombre_empresa}</td>
                  <td className="py-1.5">{m.entidad_id ? 'Enlazada' : <span className="text-amber-300">Sin enlazar</span>}</td>
                  <td className="py-1.5">{nombreMod(m.modalidad)}</td>
                  <td />
                  <td className="py-1.5">{m.vigencia_desde.slice(0, 10)}</td>
                  <td className="py-1.5 text-right">
                    <button type="button" className="text-sky-300 underline" onClick={() => editar(m)}>Editar</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div>
              <span className={label}>Empresa registrada</span>
              <select
                className={input}
                value={entidadId}
                onChange={(e) => {
                  setEntidadId(e.target.value);
                  const en = entidades.find((x) => x.id === e.target.value);
                  if (en) setNombre(en.nombre);
                }}
              >
                <option value="">— No registrada (solo nombre) —</option>
                {entidades.map((e) => (
                  <option key={e.id} value={e.id}>{e.nombre}</option>
                ))}
              </select>
            </div>
            <div>
              <span className={label}>Nombre de la empresa</span>
              <input className={input} value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </div>
            <div>
              <span className={label}>Respaldo</span>
              <select
                className={input}
                value={modalidad}
                onChange={(e) => setModalidad(e.target.value as 'ley' | 'paquete' | 'convencion')}
              >
                <option value="paquete">Paquete (semana por mes)</option>
                <option value="convencion">Convención colectiva de la construcción</option>
                <option value="ley">Ley (LOTTT, solo personal de oficina)</option>
              </select>
            </div>
            <div>
              <span className={label}>Vigencia desde</span>
              <input type="date" className={input} value={vigencia} onChange={(e) => setVigencia(e.target.value)} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => void guardarModalidad()}
            className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
          >
            {editId ? 'Actualizar empresa' : 'Agregar empresa'}
          </button>
        </section>

        <TasasInteresBcvConfig />

        <section className={card}>
          <p className={label}>Parámetros legales (LOTTT) y convención colectiva, por vigencia</p>
          <p className="mt-1 text-xs text-zinc-400">
            Vigencias existentes: {legales.map((l) => String(l.vigencia_desde).slice(0, 10)).join(', ') || '—'}
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <span className={label}>Vigencia desde</span>
              <input type="date" className={input} value={legalVigencia} onChange={(e) => setLegalVigencia(e.target.value)} />
            </div>
            {CAMPOS.map(([k, t]) => (
              <div key={k}>
                <span className={label}>{t}</span>
                <input
                  type="number"
                  step="0.01"
                  className={input}
                  value={legal[k] ?? ''}
                  onChange={(e) => setLegal({ ...legal, [k]: e.target.value })}
                />
              </div>
            ))}
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={anticipar} onChange={(e) => setAnticipar(e.target.checked)} />
              Acreditar el trimestre de prestaciones iniciado (art. 142 a)
            </label>
          </div>
          <button
            type="button"
            onClick={() => void guardarLegal()}
            className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
          >
            Guardar parámetros
          </button>
        </section>
      </div>
    </div>
  );
}
