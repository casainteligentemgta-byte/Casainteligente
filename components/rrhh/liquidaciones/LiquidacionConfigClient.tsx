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

const CAMPOS_NOMINA: Array<[string, string]> = [
  ['salario_minimo_mensual_ves', 'Salario mínimo mensual (Bs.)'],
  ['ivss_tope_salarios_minimos', 'Tope IVSS (salarios mínimos; semanal = SM × tope × 12 ÷ 52)'],
  ['rpe_tope_salarios_minimos', 'Tope RPE / paro forzoso (salarios mínimos)'],
  ['semanas_por_anio_tope', 'Semanas del año para el tope semanal (52)'],
  ['ivss_trabajador', 'IVSS trabajador (0,04 = 4 %)'],
  ['ivss_patronal', 'IVSS patrono (0,11 = 11 %, riesgo máximo)'],
  ['rpe_trabajador', 'RPE trabajador (0,005)'],
  ['rpe_patronal', 'RPE patrono (0,02)'],
  ['faov_trabajador', 'FAOV trabajador (0,01)'],
  ['faov_patronal', 'FAOV patrono (0,02)'],
  ['inces_patronal', 'INCES patrono (0,02)'],
  ['inces_min_trabajadores', 'INCES: trabajadores mínimos por entidad (5)'],
  ['pensiones_patronal', 'Contribución pensiones patrono (0,09 = 9 %)'],
  ['ingreso_minimo_integral_usd', 'Ingreso mínimo integral mensual (USD)'],
  ['cestaticket_oficina_mensual_usd', 'Cestaticket oficina mensual (USD, en Bs. a tasa BCV)'],
  ['lopcymat_patronal', 'LOPCYMAT patrono por defecto (fracción; 0,0499875 = construcción clase IV)'],
];

const BOOLS_NOMINA: Array<[string, string]> = [
  ['faov_base_integral', 'FAOV sobre salario integral (normal + alícuotas de utilidades y bono vacacional)'],
  ['pensiones_aplica', 'Aplicar la contribución especial de pensiones (9 % patronal)'],
  ['oficina_garantiza_ingreso_minimo', 'Garantizar al personal de oficina el ingreso mínimo integral (complemento no salarial)'],
];

type EntidadNomina = {
  id: string;
  nombre: string;
  lopcymat_tasa: number | string | null;
  trabajadores_declarados: number | null;
  trabajadores_sistema: number | null;
};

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
  const [boolsNomina, setBoolsNomina] = useState<Record<string, boolean>>({
    faov_base_integral: true,
    pensiones_aplica: true,
    oficina_garantiza_ingreso_minimo: true,
  });
  const [entidadesNomina, setEntidadesNomina] = useState<EntidadNomina[]>([]);
  const [edEnt, setEdEnt] = useState<Record<string, { lop: string; trab: string }>>({});

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/config'), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      setModalidades(j.modalidades ?? []);
      setEntidades(j.entidades ?? []);
      const en = (j.entidades_nomina ?? []) as EntidadNomina[];
      setEntidadesNomina(en);
      const ee: Record<string, { lop: string; trab: string }> = {};
      for (const e of en) {
        ee[e.id] = {
          lop: e.lopcymat_tasa != null ? String(e.lopcymat_tasa) : '',
          trab: e.trabajadores_declarados != null ? String(e.trabajadores_declarados) : '',
        };
      }
      setEdEnt(ee);
      const ls = (j.legales ?? []) as Legal[];
      setLegales(ls);
      const actual = ls[0] ?? (j.config as Legal);
      if (actual) {
        const o: Record<string, string> = {};
        for (const [k] of [...CAMPOS, ...CAMPOS_NOMINA]) o[k] = actual[k] != null ? String(actual[k]) : '';
        const bn: Record<string, boolean> = {};
        for (const [k] of BOOLS_NOMINA) bn[k] = actual[k] == null ? true : actual[k] === true || actual[k] === 'true';
        setBoolsNomina(bn);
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

  const guardarEntidad = async (id: string) => {
    setError(null);
    setAviso(null);
    const v = edEnt[id] ?? { lop: '', trab: '' };
    const r = await fetch(apiUrl('/api/rrhh/liquidaciones/config'), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entidad_id: id,
        lopcymat_tasa: v.lop === '' ? null : Number(v.lop),
        trabajadores_declarados: v.trab === '' ? null : Number(v.trab),
      }),
    });
    const j = await r.json();
    if (!r.ok) return setError([j.error, j.hint].filter(Boolean).join(' — ') || 'No se pudo guardar');
    setAviso('Parámetros de la entidad guardados.');
    await cargar();
  };

  const guardarLegal = async () => {
    setError(null);
    setAviso(null);
    const r = await fetch(apiUrl('/api/rrhh/liquidaciones/config'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...legal,
        ...boolsNomina,
        vigencia_desde: legalVigencia,
        prestaciones_anticipar_trimestre_iniciado: anticipar,
      }),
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

        <section className={card + ' mb-3'}>
          <p className={label}>Nómina por entidad empleadora: LOPCYMAT e INCES</p>
          <p className="mt-1 text-xs text-zinc-400">
            Tasa LOPCYMAT de cada entidad (fracción; vacío = la tasa por defecto de los parámetros legales).
            Trabajadores declarados: si se indica, se usa para decidir si la entidad paga INCES (desde el mínimo
            configurado, 5); vacío = se cuentan los trabajadores registrados en el sistema.
          </p>
          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="text-left text-[10px] uppercase text-zinc-500">
                <th className="py-1">Entidad</th>
                <th className="py-1">Tasa LOPCYMAT</th>
                <th className="py-1">Trabajadores declarados</th>
                <th className="py-1">Contados en el sistema</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {entidadesNomina.map((e) => (
                <tr key={e.id} className="border-t border-white/[0.06]">
                  <td className="py-1.5">{e.nombre}</td>
                  <td className="py-1.5 pr-2">
                    <input
                      type="number"
                      step="0.0000001"
                      min="0"
                      max="0.1"
                      className={input}
                      placeholder="Por defecto"
                      value={edEnt[e.id]?.lop ?? ''}
                      onChange={(ev) =>
                        setEdEnt({ ...edEnt, [e.id]: { lop: ev.target.value, trab: edEnt[e.id]?.trab ?? '' } })
                      }
                    />
                  </td>
                  <td className="py-1.5 pr-2">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      className={input}
                      placeholder="Automático"
                      value={edEnt[e.id]?.trab ?? ''}
                      onChange={(ev) =>
                        setEdEnt({ ...edEnt, [e.id]: { lop: edEnt[e.id]?.lop ?? '', trab: ev.target.value } })
                      }
                    />
                  </td>
                  <td className="py-1.5">{e.trabajadores_sistema ?? '—'}</td>
                  <td className="py-1.5 text-right">
                    <button
                      type="button"
                      className="text-sky-300 underline"
                      onClick={() => void guardarEntidad(e.id)}
                    >
                      Guardar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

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
          <div className="mt-5 border-t border-white/[0.06] pt-4">
            <p className={label}>Deducciones y aportes patronales de la nómina</p>
            <p className="mt-1 text-xs text-zinc-400">
              Topes semanales: salario mínimo × salarios mínimos del tope × 12 ÷ 52, por cada semana (lunes) del
              período. FAOV sobre salario integral. Pensiones 9 % y LOPCYMAT son patronales: no se descuentan al
              trabajador. LOPCYMAT por defecto: construcción de edificios, clase IV, grado promedio 93 × 5,375 /
              10.000 = 4,99875 % (Resolución INPSASEL 689, Gaceta Oficial Extraordinario N° 6.789 del 29/12/2023);
              cada entidad puede tener su tasa abajo.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {CAMPOS_NOMINA.map(([k, t]) => (
                <div key={k}>
                  <span className={label}>{t}</span>
                  <input
                    type="number"
                    step="0.0001"
                    className={input}
                    value={legal[k] ?? ''}
                    onChange={(e) => setLegal({ ...legal, [k]: e.target.value })}
                  />
                </div>
              ))}
              {BOOLS_NOMINA.map(([k, t]) => (
                <label key={k} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={boolsNomina[k] !== false}
                    onChange={(e) => setBoolsNomina({ ...boolsNomina, [k]: e.target.checked })}
                  />
                  {t}
                </label>
              ))}
            </div>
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
