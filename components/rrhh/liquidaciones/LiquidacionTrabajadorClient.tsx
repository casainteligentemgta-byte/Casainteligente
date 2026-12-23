'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { apiUrl } from '@/lib/http/apiUrl';
import type { ResultadoLiquidacion, ModalidadLiquidacion } from '@/lib/nomina/liquidacionEtapa5';

type Comparacion = {
  seleccionada: ModalidadLiquidacion;
  paquete: ResultadoLiquidacion;
  convencion: ResultadoLiquidacion;
  ley: ResultadoLiquidacion;
};

export function nombreModalidad(m: ModalidadLiquidacion | string | null | undefined): string {
  if (m === 'paquete') return 'Paquete';
  if (m === 'convencion') return 'Convención';
  return 'Ley (LOTTT)';
}

type Modalidad = {
  id: string;
  entidad_id: string | null;
  nombre_empresa: string;
  modalidad: ModalidadLiquidacion;
  prorrateo_ultimo_mes: boolean;
  vigencia_desde: string;
};

type Liquidacion = {
  id: string;
  modalidad: ModalidadLiquidacion;
  prorrateo_ultimo_mes: boolean;
  fecha_inicio: string;
  fecha_fin: string;
  tasa_bcv: number;
  total_usd: number;
  total_ves: number;
  detalle: ResultadoLiquidacion;
  estado: string;
  estado_firma: string;
  token: string | null;
  observacion_nota: string | null;
  created_at: string;
};

type Datos = {
  trabajador: { id: string; nombre: string; cedula: string; oficio: string; whatsapp: string; obra_nombre: string | null };
  ficha: {
    entidad_id: string | null;
    modalidad_override: ModalidadLiquidacion | null;
    prorrateo_override: boolean | null;
    fecha_ingreso: string | null;
    fecha_egreso: string | null;
    salario_diario_usd: number | null;
    salario_normal_diario_usd: number | null;
    anticipos_usd: number;
    vacaciones_disfrutadas_dias: number;
  } | null;
  entidadSugerida: { id: string | null; nombre: string | null; origen: string };
  fechaIngresoSugerida: string | null;
  salarioDiarioSugeridoUsd?: number | null;
  origenSalarioSugerido?: 'ficha' | 'tabulador' | null;
  salarioTabulador?: {
    nivel: number | null;
    cargoCodigo: string | null;
    cargoNombre: string | null;
    salarioDiarioVes: number | null;
    salarioDiarioUsd: number | null;
    tasaBcv: number | null;
    vigenciaDesde: string | null;
    origen: string;
  } | null;
  esObrero?: boolean;
  modalidades: Modalidad[];
  entidades: Array<{ id: string; nombre: string }>;
  liquidaciones: Liquidacion[];
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const input = 'w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-zinc-100';
const label = 'block text-[11px] font-semibold uppercase tracking-wide text-zinc-500';

const usd = (n: number | null | undefined) => 'USD ' + Number(n ?? 0).toFixed(2);
const ves = (n: number | null | undefined) =>
  'Bs. ' + Number(n ?? 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const hoy = () => new Date().toISOString().slice(0, 10);

export default function LiquidacionTrabajadorClient({ empleadoId }: { empleadoId: string }) {
  const [d, setD] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [entidadId, setEntidadId] = useState('');
  const [modalidad, setModalidad] = useState<'' | ModalidadLiquidacion>('');
  const [prorrateo, setProrrateo] = useState<'auto' | 'si' | 'no'>('auto');
  const [inicio, setInicio] = useState('');
  const [fin, setFin] = useState(hoy());
  const [salario, setSalario] = useState('');
  const [salarioNormal, setSalarioNormal] = useState('');
  const [tasa, setTasa] = useState('');
  const [diasUltimo, setDiasUltimo] = useState('');
  const [diasMes, setDiasMes] = useState('');
  const [anticipos, setAnticipos] = useState('');
  const [vacDisf, setVacDisf] = useState('');

  const [previa, setPrevia] = useState<{
    resultado: ResultadoLiquidacion;
    modalidad: ModalidadLiquidacion;
    prorrateo: boolean;
    origenModalidad: string;
    comparacion: Comparacion | null;
    esObrero: boolean;
  } | null>(null);

  // Para una liquidación concreta: sin valor = lo que dice la ficha.
  const [modLiq, setModLiq] = useState<'' | ModalidadLiquidacion>('');
  const [prorrLiq, setProrrLiq] = useState<'' | 'si' | 'no'>('');

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/trabajador/' + empleadoId), { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      const datos = j as Datos;
      setD(datos);
      setEntidadId(datos.ficha?.entidad_id ?? datos.entidadSugerida.id ?? '');
      setModalidad(datos.ficha?.modalidad_override ?? '');
      setProrrateo(
        datos.ficha?.prorrateo_override == null ? 'auto' : datos.ficha.prorrateo_override ? 'si' : 'no',
      );
      setInicio(datos.ficha?.fecha_ingreso ?? datos.fechaIngresoSugerida ?? '');
      if (datos.ficha?.fecha_egreso) setFin(datos.ficha.fecha_egreso);
      if (datos.ficha?.salario_diario_usd != null) setSalario(String(datos.ficha.salario_diario_usd));
      else if (datos.salarioDiarioSugeridoUsd != null) setSalario(String(datos.salarioDiarioSugeridoUsd));
      if (datos.ficha?.salario_normal_diario_usd != null) setSalarioNormal(String(datos.ficha.salario_normal_diario_usd));
      if (datos.ficha?.anticipos_usd) setAnticipos(String(datos.ficha.anticipos_usd));
      if (datos.ficha?.vacaciones_disfrutadas_dias) setVacDisf(String(datos.ficha.vacaciones_disfrutadas_dias));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [empleadoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const modalidadEmpresa = useMemo(() => {
    if (!d || !entidadId) return null;
    const corte = fin || hoy();
    return (
      d.modalidades
        .filter((m) => m.entidad_id === entidadId && m.vigencia_desde.slice(0, 10) <= corte)
        .sort((a, b) => b.vigencia_desde.localeCompare(a.vigencia_desde))[0] ?? null
    );
  }, [d, entidadId, fin]);

  const cuerpo = (extra: Record<string, unknown> = {}) => ({
    empleado_id: empleadoId,
    entidad_id: entidadId || null,
    modalidad: modLiq || null,
    prorrateo_ultimo_mes: prorrLiq === '' ? null : prorrLiq === 'si',
    fecha_inicio: inicio,
    fecha_fin: fin,
    salario_diario_usd: Number(salario),
    salario_normal_diario_usd: salarioNormal ? Number(salarioNormal) : null,
    tasa_bcv: tasa ? Number(tasa) : null,
    dias_ultimo_mes: diasUltimo !== '' ? Number(diasUltimo) : null,
    dias_del_mes: diasMes !== '' ? Number(diasMes) : null,
    anticipos_usd: anticipos !== '' ? Number(anticipos) : null,
    vacaciones_disfrutadas_dias: vacDisf !== '' ? Number(vacDisf) : null,
    ...extra,
  });

  const calcular = async (guardar: boolean) => {
    setBusy(true);
    setError(null);
    setAviso(null);
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo({ guardar })),
      });
      const j = await r.json();
      if (!r.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' — '));
      setPrevia({
        resultado: j.resultado,
        modalidad: j.modalidad,
        prorrateo: j.prorrateo,
        origenModalidad: j.origenModalidad,
        comparacion: (j.comparacion as Comparacion | undefined) ?? null,
        esObrero: j.esObrero !== false,
      });
      if (guardar) {
        setAviso('Liquidación guardada.');
        await cargar();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const guardarFicha = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/trabajador/' + empleadoId), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entidad_id: entidadId || null,
          modalidad_override: modalidad || null,
          prorrateo_override: prorrateo === 'auto' ? null : prorrateo === 'si',
          fecha_ingreso: inicio || null,
          fecha_egreso: fin || null,
          salario_diario_usd: salario || null,
          salario_normal_diario_usd: salarioNormal || null,
          anticipos_usd: anticipos || 0,
          vacaciones_disfrutadas_dias: vacDisf || 0,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo guardar');
      setAviso('Datos guardados.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const cambiarEstado = async (id: string, estado: string) => {
    setBusy(true);
    try {
      const r = await fetch(apiUrl('/api/rrhh/liquidaciones/' + id), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? 'No se pudo cambiar el estado');
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const enlaceFirma = (l: Liquidacion) =>
    typeof window !== 'undefined' && l.token
      ? window.location.origin + '/registro/liquidacion/' + l.id + '?token=' + encodeURIComponent(l.token)
      : '';

  const whatsapp = (l: Liquidacion) => {
    const tel = (d?.trabajador.whatsapp ?? '').replace(/\D/g, '');
    const nombre = (d?.trabajador.nombre ?? '').split(/\s+/)[0] || '';
    const txt =
      'Hola ' + nombre + '. Tu liquidación del ' + l.fecha_inicio + ' al ' + l.fecha_fin +
      ' está lista (' + usd(l.total_usd) + '). Revísala, confirma tu cédula y fírmala en este enlace personal:\n\n' +
      enlaceFirma(l);
    return 'https://wa.me/' + tel + '?text=' + encodeURIComponent(txt);
  };

  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-6 text-zinc-100">
      <div className="mx-auto max-w-4xl">
        <RrhhSubnavEnlaces className="mb-4" />
        <Link href="/rrhh/liquidaciones" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
          <ArrowLeft className="h-3.5 w-3.5" /> Liquidaciones
        </Link>
        <h1 className="mb-1 text-xl font-bold">{d?.trabajador.nombre ?? 'Trabajador'}</h1>
        <p className="mb-4 text-xs text-zinc-400">
          {[d?.trabajador.cedula, d?.trabajador.oficio, d?.trabajador.obra_nombre].filter(Boolean).join(' · ')}
        </p>

        {error ? <p className="mb-3 rounded-lg bg-red-950/50 px-3 py-2 text-xs text-red-300">{error}</p> : null}
        {aviso ? <p className="mb-3 rounded-lg bg-emerald-950/50 px-3 py-2 text-xs text-emerald-300">{aviso}</p> : null}

        <section className={card + ' mb-3'}>
          <p className={label}>Datos para la liquidación</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <div>
              <span className={label}>Empresa empleadora</span>
              <select className={input} value={entidadId} onChange={(e) => setEntidadId(e.target.value)}>
                <option value="">— Sin empresa —</option>
                {(d?.entidades ?? []).map((e) => (
                  <option key={e.id} value={e.id}>{e.nombre}</option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-zinc-500">
                Sugerida: {d?.entidadSugerida.nombre ?? '—'} ({d?.entidadSugerida.origen})
              </p>
            </div>
            <div>
              <span className={label}>Forma de cobro del trabajador</span>
              <select className={input} value={modalidad} onChange={(e) => setModalidad(e.target.value as '' | ModalidadLiquidacion)} data-ficha-modalidad>
                <option value="">Sin seleccionar (por defecto: {d?.esObrero === false ? 'Ley LOTTT, personal de oficina' : 'Paquete'})</option>
                <option value="paquete">Paquete (una semana de salario por cada mes completo)</option>
                <option value="convencion">Convención colectiva de la construcción</option>
                <option value="ley">Ley (LOTTT, personal de oficina)</option>
              </select>
              <p className="mt-1 text-[10px] text-zinc-500">
                Se calculan siempre el paquete y la convención; la liquidación paga lo que se seleccione aquí.
                {modalidadEmpresa ? ' Respaldo de la empresa: ' + nombreModalidad(modalidadEmpresa.modalidad) + '.' : ''}
              </p>
            </div>
            <div>
              <span className={label}>Prorrateo del último mes (paquete)</span>
              <select className={input} value={prorrateo} onChange={(e) => setProrrateo(e.target.value as 'auto' | 'si' | 'no')} data-ficha-prorrateo>
                <option value="auto">No (por defecto: el mes incompleto no se paga)</option>
                <option value="si">Sí, pagar prorrateo por días calendario</option>
                <option value="no">No</option>
              </select>
            </div>
            <div>
              <span className={label}>Fecha de ingreso</span>
              <input type="date" className={input} value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div>
              <span className={label}>Fecha de egreso / corte</span>
              <input type="date" className={input} value={fin} onChange={(e) => setFin(e.target.value)} />
            </div>
            <div>
              <span className={label}>Salario diario (USD)</span>
              <input type="number" step="0.01" className={input} value={salario} onChange={(e) => setSalario(e.target.value)} />
              {d?.salarioTabulador?.salarioDiarioVes != null ? (
                <p className="mt-1 text-[11px] text-zinc-400">
                  Tabulador según el cargo
                  {d.salarioTabulador.cargoCodigo ? ' ' + d.salarioTabulador.cargoCodigo : ''}
                  {d.salarioTabulador.nivel ? ' (nivel ' + d.salarioTabulador.nivel + ')' : ''}: Bs.{' '}
                  {Number(d.salarioTabulador.salarioDiarioVes).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
                  {d.salarioTabulador.salarioDiarioUsd != null
                    ? ' ≈ USD ' + Number(d.salarioTabulador.salarioDiarioUsd).toFixed(4)
                    : ''}
                  {d.salarioTabulador.tasaBcv ? ' (BCV ' + Number(d.salarioTabulador.tasaBcv).toLocaleString('es-VE') + ')' : ''}
                  {d.salarioTabulador.origen === 'override_trabajador' ? ' · pactado en la ficha' : ''}
                  {d.origenSalarioSugerido === 'tabulador' ? ' · sugerido' : ''}
                </p>
              ) : null}
            </div>
            <div>
              <span className={label}>Salario normal diario (USD, ley)</span>
              <input
                type="number"
                step="0.01"
                className={input}
                value={salarioNormal}
                onChange={(e) => setSalarioNormal(e.target.value)}
                placeholder="Igual al salario diario"
              />
            </div>
            <div>
              <span className={label}>Tasa BCV (Bs/USD)</span>
              <input
                type="number"
                step="0.0001"
                className={input}
                value={tasa}
                onChange={(e) => setTasa(e.target.value)}
                placeholder="Automática (BCV de la fecha)"
              />
            </div>
            <div>
              <span className={label}>Anticipos ya pagados (USD)</span>
              <input type="number" step="0.01" className={input} value={anticipos} onChange={(e) => setAnticipos(e.target.value)} />
            </div>
            <div>
              <span className={label}>Días último mes (manual)</span>
              <input type="number" className={input} value={diasUltimo} onChange={(e) => setDiasUltimo(e.target.value)} placeholder="Según fechas" />
            </div>
            <div>
              <span className={label}>Días del mes en curso (manual)</span>
              <input type="number" className={input} value={diasMes} onChange={(e) => setDiasMes(e.target.value)} placeholder="Según calendario" />
            </div>
            <div>
              <span className={label}>Vacaciones ya disfrutadas (días, ley)</span>
              <input type="number" className={input} value={vacDisf} onChange={(e) => setVacDisf(e.target.value)} />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void calcular(false)}
              className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              Calcular liquidación / paquete
            </button>
            <button
              type="button"
              disabled={busy || !previa}
              onClick={() => void calcular(true)}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              Guardar liquidación
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void guardarFicha()}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              Guardar datos del trabajador
            </button>
          </div>
        </section>

        <section className={card + ' mb-3'} data-liquidacion-opciones>
          <p className={label}>Ajustes solo para esta liquidación (opcional)</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <div>
              <span className={label}>Forma de cobro en esta liquidación</span>
              <select className={input} value={modLiq} onChange={(e) => setModLiq(e.target.value as '' | ModalidadLiquidacion)}>
                <option value="">Según la ficha del trabajador</option>
                <option value="paquete">Paquete</option>
                <option value="convencion">Convención</option>
                <option value="ley">Ley (LOTTT, personal de oficina)</option>
              </select>
            </div>
            <div>
              <span className={label}>Prorrateo del último mes en esta liquidación</span>
              <select className={input} value={prorrLiq} onChange={(e) => setProrrLiq(e.target.value as '' | 'si' | 'no')}>
                <option value="">Según la ficha del trabajador</option>
                <option value="si">Sí, pagar prorrateo</option>
                <option value="no">No pagar prorrateo</option>
              </select>
            </div>
          </div>
        </section>

        {previa ? (
          <section className={card + ' mb-3'} data-liquidacion-previa>
            <Desglose r={previa.resultado} titulo="Vista previa" />
            <p className="mt-2 text-[11px] text-zinc-500">
              Modalidad aplicada: {nombreModalidad(previa.modalidad)}
              {previa.modalidad === 'paquete' ? (previa.prorrateo ? ' con prorrateo del último mes' : ' sin prorrateo') : ''}
              {' · '}origen: {previa.origenModalidad}
            </p>
            {previa.comparacion ? <ComparacionLado c={previa.comparacion} aplicada={previa.modalidad} esObrero={previa.esObrero} /> : null}
          </section>
        ) : null}

        <section className={card}>
          <p className={label}>Liquidaciones guardadas</p>
          {(d?.liquidaciones ?? []).length === 0 ? (
            <p className="mt-2 text-xs text-zinc-500">Sin liquidaciones guardadas.</p>
          ) : (
            <ul className="mt-2 space-y-3">
              {(d?.liquidaciones ?? []).map((l) => (
                <li key={l.id} className="rounded-xl bg-black/30 p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {nombreModalidad(l.modalidad)} · {l.fecha_inicio} al {l.fecha_fin}
                    </span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 uppercase">{l.estado}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 uppercase">firma: {l.estado_firma}</span>
                    <span className="font-mono text-emerald-300">{usd(l.total_usd)} · {ves(l.total_ves)}</span>
                  </div>
                  {l.observacion_nota ? <p className="mt-1 text-amber-300">Observación: {l.observacion_nota}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <a
                      href={apiUrl('/api/rrhh/liquidaciones/' + l.id + '/pdf')}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-300 underline"
                    >
                      PDF
                    </a>
                    {l.estado !== 'anulada' && l.estado_firma !== 'firmado' && l.token ? (
                      <>
                        <button
                          type="button"
                          className="text-sky-300 underline"
                          onClick={() => {
                            void navigator.clipboard?.writeText(enlaceFirma(l));
                            setAviso('Enlace de firma copiado.');
                          }}
                        >
                          Copiar enlace de firma
                        </button>
                        <a href={whatsapp(l)} target="_blank" rel="noreferrer" className="text-emerald-300 underline">
                          WhatsApp (envío manual)
                        </a>
                      </>
                    ) : null}
                    {l.estado === 'calculada' ? (
                      <button type="button" disabled={busy} className="text-emerald-300 underline" onClick={() => void cambiarEstado(l.id, 'aprobada')}>
                        Aprobar
                      </button>
                    ) : null}
                    {l.estado === 'aprobada' ? (
                      <button type="button" disabled={busy} className="text-emerald-300 underline" onClick={() => void cambiarEstado(l.id, 'pagada')}>
                        Marcar pagada
                      </button>
                    ) : null}
                    {l.estado === 'calculada' || l.estado === 'aprobada' ? (
                      <button type="button" disabled={busy} className="text-red-300 underline" onClick={() => void cambiarEstado(l.id, 'anulada')}>
                        Anular
                      </button>
                    ) : null}
                  </div>
                  {l.detalle ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-zinc-400">Ver desglose</summary>
                      <div className="mt-2">
                        <Desglose r={l.detalle} />
                      </div>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function Desglose({ r, titulo }: { r: ResultadoLiquidacion; titulo?: string }) {
  const t = r.tiempo;
  return (
    <div>
      {titulo ? <p className={label}>{titulo}</p> : null}
      <p className="mt-1 text-xs text-zinc-400">
        Tiempo de servicio: {t.mesesCompletos} mes(es) completo(s)
        {t.diasUltimoMes > 0 ? ' y ' + t.diasUltimoMes + ' día(s)' : ''} · {t.aniosCompletos} año(s) cumplido(s) · mes en
        curso de {t.diasDelMesEnCurso} días
      </p>
      {r.desgloseLey ? (
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <Dato t="Vacaciones" v={r.desgloseLey.vacacionesDias.toFixed(2) + ' días'} />
          <Dato t="Bono vacacional" v={r.desgloseLey.bonoVacacionalDias.toFixed(2) + ' días'} />
          <Dato t="Utilidades" v={r.desgloseLey.utilidadesDias.toFixed(2) + ' días'} />
          <Dato
            t="Prestaciones"
            v={usd(r.desgloseLey.prestacionesUsd) + ' (' + (r.desgloseLey.prestacionesElegidas === 'garantia' ? 'garantía' : 'retroactivo') + ')'}
          />
        </div>
      ) : null}
      {r.desgloseConvencion ? (
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <Dato t="Meses computados (CCT)" v={String(String(r.desgloseConvencion.mesesFraccionAnio))} />
          <Dato t="Vacaciones y bono" v={r.desgloseConvencion.vacacionesBonoDias.toFixed(2) + ' días'} />
          <Dato t="Utilidades" v={r.desgloseConvencion.utilidadesDias.toFixed(2) + ' días'} />
          <Dato
            t="Prestaciones"
            v={
              usd(r.desgloseConvencion.prestacionesUsd) +
              ' (' +
              (r.desgloseConvencion.prestacionesElegidas === 'garantia' ? 'garantía' : 'retroactivo') +
              ')'
            }
          />
        </div>
      ) : null}
      {r.desglosePaquete ? (
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <Dato t="Paquete por mes" v={usd(r.desglosePaquete.montoPorMesUsd) + ' (' + r.desglosePaquete.diasPorMes + ' días)'} />
          <Dato t="Meses completos" v={r.desglosePaquete.mesesCompletos + ' → ' + usd(r.desglosePaquete.montoMesesUsd)} />
          <Dato
            t="Último mes"
            v={
              r.desglosePaquete.prorrateoAplica
                ? r.desglosePaquete.diasUltimoMes + '/' + r.desglosePaquete.diasDelMes + ' → ' + usd(r.desglosePaquete.montoProrrateoUsd)
                : r.desglosePaquete.diasUltimoMes > 0
                  ? r.desglosePaquete.diasUltimoMes + ' días sin prorrateo'
                  : '—'
            }
          />
          <Dato t="Paquete acumulado" v={usd(r.totalUsd)} />
        </div>
      ) : null}
      <table className="mt-3 w-full text-xs">
        <thead>
          <tr className="text-left text-[10px] uppercase text-zinc-500">
            <th className="py-1">Concepto</th>
            <th className="py-1 text-right">USD</th>
            <th className="py-1 text-right">Bs.</th>
          </tr>
        </thead>
        <tbody>
          {r.lineas.map((l, i) => (
            <tr key={l.codigo + i} className="border-t border-white/5 align-top">
              <td className="py-1.5 pr-2">
                {l.concepto}
                {l.detalle ? <span className="block text-[10px] text-zinc-500">{l.detalle}</span> : null}
              </td>
              <td className="py-1.5 text-right font-mono">{l.usd.toFixed(2)}</td>
              <td className="py-1.5 text-right font-mono">
                {l.ves.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-base font-bold text-emerald-300">
        Total: {usd(r.totalUsd)} = {ves(r.totalVes)}
      </p>
      <p className="text-[11px] text-zinc-500">
        Tasa BCV {r.tasaBcv.toFixed(4)} Bs/USD{r.tasaBcvFecha ? ' · ' + r.tasaBcvFecha : ''}
        {!(r.tasaBcv > 0) ? ' · Sin tasa BCV: indique la tasa manualmente.' : ''}
      </p>
      <p className="mt-2 rounded-lg border border-white/10 bg-white/[0.03] p-2 text-xs font-semibold">{r.leyenda}</p>
      {r.notas.map((n, i) => (
        <p key={i} className="mt-1 text-[11px] text-zinc-500">• {n}</p>
      ))}
    </div>
  );
}

function Dato({ t, v }: { t: string; v: string }) {
  return (
    <div className="rounded-lg bg-black/30 p-2">
      <p className="text-[10px] uppercase text-zinc-500">{t}</p>
      <p className="font-semibold">{v}</p>
    </div>
  );
}

function ComparacionLado({ c, aplicada, esObrero }: { c: Comparacion; aplicada: ModalidadLiquidacion; esObrero: boolean }) {
  const marca = (m: ModalidadLiquidacion) => (m === aplicada ? ' · SE PAGA' : '');
  const borde = (m: ModalidadLiquidacion) =>
    m === aplicada ? 'border-emerald-400/50 bg-emerald-950/20' : 'border-white/10 bg-white/[0.03]';
  const cols: Array<{ m: ModalidadLiquidacion; r: ResultadoLiquidacion; sub: string }> = [
    { m: 'paquete', r: c.paquete, sub: 'Semana por mes completo; todo incluido' },
    { m: 'convencion', r: c.convencion, sub: 'CCT construcción: vac./bono 80 días, utilidades 100 días' },
  ];
  if (!esObrero || aplicada === 'ley') cols.push({ m: 'ley', r: c.ley, sub: 'Personal de oficina' });
  return (
    <div className="mt-3" data-liquidacion-comparacion>
      <p className="text-xs font-semibold text-amber-200">Comparación: paquete y convención lado a lado</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {cols.map((x) => (
          <div key={x.m} className={'rounded-xl border p-3 ' + borde(x.m)}>
            <p className="text-xs font-semibold">
              {nombreModalidad(x.m)}
              {marca(x.m)}
            </p>
            <p className="text-sm">
              {usd(x.r.totalUsd)} · {ves(x.r.totalVes)}
            </p>
            <p className="text-[11px] text-zinc-400">{x.sub}</p>
          </div>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-zinc-500">
        Se paga lo que indica la ficha del trabajador (o el ajuste de esta liquidación).
      </p>
    </div>
  );
}
