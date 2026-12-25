'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, FileText } from 'lucide-react';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import SignedStorageImg from '@/components/storage/SignedStorageImg';
import FormaCobroLiquidacionFicha from '@/components/rrhh/liquidaciones/FormaCobroLiquidacionFicha';
import IslrAriFicha from '@/components/rrhh/trabajadores/IslrAriFicha';
import EgresoFichaTrabajador from '@/components/rrhh/egresos/EgresoFichaTrabajador';
import { ETIQUETA_ESTADO_ASISTENCIA, type EstadoAsistencia } from '@/lib/rrhh/asistencia/estados';
import { ETIQUETA_ESTADO_FICHA } from '@/lib/rrhh/asistencia/clasificarEstado';
import { etiquetaDowIso } from '@/lib/rrhh/asistencia/resumenSemanal';
import { ETIQUETA_ETAPA, type EtapaCandidato } from '@/lib/rrhh/captacion/etapas';
import {
  ETIQUETA_TIPO_DOCUMENTO,
  TIPOS_DOCUMENTO_CAPTACION,
  type TipoDocumentoCaptacion,
} from '@/lib/rrhh/captacion/checklist';
import { hrefCaptacion } from '@/lib/rrhh/hrefSolicitudPersonal';
import { hrefAsistenciaDiaria, hrefListaTrabajadores } from '@/lib/rrhh/hrefTrabajadores';
import { apiUrl } from '@/lib/http/apiUrl';
import {
  AVISO_CARGO_SIN_CODIGO,
  CARGOS_OBREROS,
  cargoOficialPorCodigo,
  cargosAgrupadosPorNivel,
} from '@/lib/constants/cargosObreros';
import { leerProyectoRrhhContexto } from '@/lib/rrhh/proyectoRrhhContexto';
import { muestraFichaTrabajador, respuestaPideMuestraLocal } from '@/lib/rrhh/asistencia/muestraSinSesion';

type Props = { empleadoId: string };

type Resumen = {
  semana_inicio: string;
  dias_trabajados: number;
  dias_laborables: number;
  dias_descanso: number;
  dias_ausente: number;
  horas_extra: number;
  horas_nocturnas: number;
  dias_feriado: number;
  por_fecha: Record<string, EstadoAsistencia>;
};

type Detalle = {
  trabajador: {
    id: string;
    nombre: string;
    cedula: string;
    whatsapp: string;
    email: string;
    oficio: string;
    cargo_codigo?: string | null;
    cargo_nombre?: string | null;
    cargo_nivel: number | null;
    cargo_sin_codigo?: boolean;
    estatus_cuadrilla: string | null;
    estado: 'activo' | 'inactivo' | 'candidato';
    entidad_nombre: string | null;
    obra_nombre: string | null;
    proyecto_id: string | null;
    foto_url: string | null;
  };
  etapa: EtapaCandidato;
  documentos: Array<{ tipo: TipoDocumentoCaptacion; estado: string; url?: string | null }>;
  historial: Array<{ etapa: string; nota?: string | null; created_at: string }>;
  contratos: Array<{ id: string; estado: string; pdf_url: string; fecha_ingreso?: string | null }>;
  parafiscales: Array<{
    organismo: string;
    estado: string;
    numero?: string | null;
    fecha?: string | null;
    soporte_path?: string | null;
    soporte_url?: string | null;
  }>;
  tabulador: {
    cargo_nombre?: string;
    nivel_salarial?: number;
    salario_base_mensual?: number;
    vigente?: {
      nivel: number | null;
      salario_diario_ves: number;
      salario_semanal_ves: number | null;
      salario_diario_usd: number | null;
      tasa_bcv: number | null;
      vigencia_desde: string | null;
      origen: string;
    } | null;
  } | null;
  asistencia: { semana_actual: Resumen; ultimas_4: Resumen[] };
  recibos?: Array<{
    id: string;
    estado: string;
    neto_usd: number;
    neto_ves: number;
    semana_inicio?: string | null;
    pdf_url?: string;
    observacion_nota?: string | null;
  }>;
  muestra?: boolean;
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const btn = 'inline-flex min-h-[2.75rem] items-center justify-center rounded-xl px-3 py-2 text-xs font-semibold';

async function postJson(url: string, body: unknown) {
  const res = await fetch(apiUrl(url), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((j as { error?: string }).error || 'No se guardó');
}

export default function FichaTrabajadorClient({ empleadoId }: Props) {
  const search = useSearchParams();
  const mod = (search.get('proyecto_modulo') ?? leerProyectoRrhhContexto() ?? '').trim();
  const [d, setD] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [busy, setBusy] = useState(false);
  const [cargoSel, setCargoSel] = useState('');
  const [cargoMsg, setCargoMsg] = useState<string | null>(null);
  const cargosPorNivel = cargosAgrupadosPorNivel(CARGOS_OBREROS);

  async function guardarCargo() {
    if (!cargoSel) return;
    setBusy(true);
    setCargoMsg(null);
    try {
      const res = await fetch(apiUrl(`/api/rrhh/trabajadores/${empleadoId}`), {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cargo_codigo: cargoSel }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'No se pudo guardar el cargo');
      setCargoSel('');
      await cargar();
    } catch (e) {
      setCargoMsg(e instanceof Error ? e.message : 'Error');
    } finally {
      setBusy(false);
    }
  }

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(apiUrl(`/api/rrhh/trabajadores/${empleadoId}`), { credentials: 'include' });
      const j = await res.json();
      if (respuestaPideMuestraLocal(res, j as { code?: string })) {
        setD(muestraFichaTrabajador(empleadoId) as Detalle);
        return;
      }
      if (!res.ok) throw new Error(j.hint || j.error || 'No se cargó la ficha');
      setD(j as Detalle);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setCargando(false);
    }
  }, [empleadoId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (cargando) {
    return <p className="p-8 text-sm text-zinc-500">Cargando ficha…</p>;
  }
  if (error || !d) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10">
        <p className="text-sm text-rose-300">{error ?? 'Sin datos'}</p>
        <Link href={hrefListaTrabajadores()} className="mt-4 inline-block text-sm text-sky-300 underline">
          Volver al listado
        </Link>
      </div>
    );
  }

  const t = d.trabajador;
  const sa = d.asistencia.semana_actual;

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-24 text-zinc-100">
      <div className="mx-auto max-w-lg px-4 pt-6">
        <RrhhSubnavEnlaces proyectoModuloId={mod || t.proyecto_id} className="mb-4" />
        <Link
          href={hrefListaTrabajadores()}
          className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          Trabajadores
        </Link>

        {d.muestra ? (
          <p className="mb-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-zinc-400">
            Muestra local (sin sesión). No son datos de un trabajador real.
          </p>
        ) : null}
        <header className={`${card} mb-3 flex gap-3`}>
          {t.foto_url ? (
            <SignedStorageImg src={t.foto_url} alt="" className="h-16 w-16 rounded-2xl object-cover" />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/5 text-lg font-bold text-zinc-500">
              {t.nombre.slice(0, 1) || '?'}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold">{t.nombre || 'Sin nombre'}</h1>
            <p className="text-xs text-zinc-400">C.I. {t.cedula || '—'}</p>
            {t.cargo_sin_codigo ?? !cargoOficialPorCodigo(t.cargo_codigo) ? (
              <p className="mt-1 inline-block rounded-lg border border-red-400/50 bg-red-950/40 px-2 py-1 text-xs font-bold text-red-200">
                ⚠ {AVISO_CARGO_SIN_CODIGO}
                {t.cargo_nombre ? ` (cargo registrado: «${t.cargo_nombre}»)` : ''}
              </p>
            ) : null}
            <div className="mt-1 flex flex-wrap gap-1">
              <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-semibold">
                {ETIQUETA_ESTADO_FICHA[t.estado]}
              </span>
              <span className="rounded-full border border-fuchsia-400/30 bg-fuchsia-950/40 px-2 py-0.5 text-[10px] text-fuchsia-100">
                {ETIQUETA_ETAPA[d.etapa] ?? d.etapa}
              </span>
            </div>
          </div>
        </header>

        <section className={`${card} mb-3`}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Datos personales</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="text-[10px] text-zinc-500">WhatsApp</dt>
              <dd>{t.whatsapp || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] text-zinc-500">Correo</dt>
              <dd className="truncate">{t.email || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] text-zinc-500">Oficio</dt>
              <dd>{t.oficio || '—'}</dd>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <select
                  value={cargoSel || cargoOficialPorCodigo(t.cargo_codigo)?.codigo || ''}
                  onChange={(ev) => setCargoSel(ev.target.value)}
                  className="max-w-[220px] rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
                  aria-label="Oficio del tabulador"
                >
                  <option value="" className="bg-zinc-900">
                    Elige el oficio oficial…
                  </option>
                  {Array.from(cargosPorNivel.entries()).map(([nivel, cargos]) => (
                    <optgroup key={nivel} label={`Nivel ${nivel}`}>
                      {cargos.map((c) => (
                        <option key={c.codigo} value={c.codigo} className="bg-zinc-900">
                          {c.codigo} {c.nombre}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !cargoSel || cargoSel === cargoOficialPorCodigo(t.cargo_codigo)?.codigo}
                  onClick={() => void guardarCargo()}
                  className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-semibold text-white disabled:opacity-40"
                >
                  Guardar cargo
                </button>
              </div>
              {cargoMsg ? <p className="mt-1 text-xs text-red-300">{cargoMsg}</p> : null}
            </div>
            <div>
              <dt className="text-[10px] text-zinc-500">Cuadrilla</dt>
              <dd>{t.estatus_cuadrilla || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] text-zinc-500">Entidad</dt>
              <dd>{t.entidad_nombre || '—'}</dd>
            </div>
            <div>
              <dt className="text-[10px] text-zinc-500">Obra actual</dt>
              <dd>{t.obra_nombre || '—'}</dd>
            </div>
          </dl>
        </section>

        <section className={`${card} mb-3`}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Salario / tabulador</p>
          <p className="mt-2 text-sm">
            Nivel {t.cargo_nivel ?? d.tabulador?.nivel_salarial ?? '—'}
            {d.tabulador?.salario_base_mensual != null
              ? ` · Bs. ${Number(d.tabulador.salario_base_mensual).toLocaleString('es-VE')}/mes`
              : ''}
          </p>
          <p className="text-xs text-zinc-500">{d.tabulador?.cargo_nombre ?? t.oficio}</p>
          {d.tabulador?.vigente ? (
            <div className="mt-2 rounded-xl border border-emerald-400/30 bg-emerald-950/20 p-2 text-xs">
              <p className="font-semibold text-emerald-200">
                Tabulador vigente{d.tabulador.vigente.nivel ? ' · nivel ' + d.tabulador.vigente.nivel : ''}: Bs.{' '}
                {Number(d.tabulador.vigente.salario_diario_ves).toLocaleString('es-VE', { minimumFractionDigits: 2 })}/día
                {d.tabulador.vigente.salario_semanal_ves != null
                  ? ' · Bs. ' +
                    Number(d.tabulador.vigente.salario_semanal_ves).toLocaleString('es-VE', { minimumFractionDigits: 2 }) +
                    '/semana (7 días)'
                  : ''}
              </p>
              <p className="text-zinc-400">
                {d.tabulador.vigente.salario_diario_usd != null
                  ? '≈ USD ' + Number(d.tabulador.vigente.salario_diario_usd).toFixed(4) + '/día'
                  : ''}
                {d.tabulador.vigente.tasa_bcv
                  ? ' a tasa BCV ' + Number(d.tabulador.vigente.tasa_bcv).toLocaleString('es-VE')
                  : ''}
                {d.tabulador.vigente.origen === 'override_trabajador' ? ' · salario pactado en la ficha' : ''}
                {d.tabulador.vigente.vigencia_desde ? ' · vigente desde ' + d.tabulador.vigente.vigencia_desde : ''}
              </p>
            </div>
          ) : null}
        </section>

        <IslrAriFicha empleadoId={empleadoId} />

        <section className={`${card} mb-3`}>
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Contratos</p>
            <Link href="/rrhh/contratos-obra" className="text-[11px] text-sky-300">
              Ver todos
            </Link>
          </div>
          {d.contratos.length === 0 ? (
            <p className="mt-2 text-xs text-zinc-500">Sin contratos de obra.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {d.contratos.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-zinc-300">{c.estado.replace(/_/g, ' ')}</span>
                  <a href={c.pdf_url} target="_blank" rel="noopener noreferrer" className={`${btn} bg-sky-800 text-white`}>
                    <FileText className="mr-1 h-3.5 w-3.5" /> PDF
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${card} mb-3`}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Documentos</p>
          <ul className="mt-2 space-y-1.5">
            {TIPOS_DOCUMENTO_CAPTACION.map((tipo) => {
              const doc = d.documentos.find((x) => x.tipo === tipo);
              return (
                <li key={tipo} className="flex items-center justify-between text-sm">
                  <span>{ETIQUETA_TIPO_DOCUMENTO[tipo]}</span>
                  {doc?.url ? (
                    <a href={doc.url} target="_blank" rel="noreferrer" className="text-xs text-sky-300 underline">
                      {doc.estado}
                    </a>
                  ) : (
                    <span className="text-xs text-zinc-500">{doc?.estado ?? 'pendiente'}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <Link href={hrefCaptacion({ candidatoId: empleadoId, proyectoModuloId: mod || t.proyecto_id })} className="mt-3 inline-block text-[11px] text-fuchsia-300">
            Abrir en captación
          </Link>
        </section>

        <section className={`${card} mb-3`}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">IVSS / FAOV / INCES</p>
          <ul className="mt-2 space-y-3">
            {(['IVSS', 'FAOV', 'INCES'] as const).map((org) => {
              const p = d.parafiscales.find((x) => x.organismo === org);
              return (
                <li key={org} className="rounded-xl border border-white/5 p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{org}</span>
                    <select
                      className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs"
                      value={p?.estado ?? 'pendiente'}
                      disabled={busy}
                      onChange={(e) => {
                        setBusy(true);
                        void postJson(`/api/rrhh/captacion/candidato/${empleadoId}/parafiscales`, {
                          organismo: org,
                          estado: e.target.value,
                          numero: p?.numero,
                          fecha: p?.fecha,
                          soporte_path: p?.soporte_path,
                        })
                          .then(() => cargar())
                          .finally(() => setBusy(false));
                      }}
                    >
                      <option value="pendiente">Pendiente</option>
                      <option value="inscrito">Inscrito</option>
                      <option value="no_aplica">No aplica</option>
                    </select>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <input
                      placeholder="Número"
                      defaultValue={p?.numero ?? ''}
                      className="h-9 rounded-lg border border-white/10 bg-black/40 px-2 text-xs"
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v === (p?.numero ?? '')) return;
                        setBusy(true);
                        void postJson(`/api/rrhh/captacion/candidato/${empleadoId}/parafiscales`, {
                          organismo: org,
                          estado: p?.estado ?? 'pendiente',
                          numero: v,
                          fecha: p?.fecha,
                          soporte_path: p?.soporte_path,
                        })
                          .then(() => cargar())
                          .finally(() => setBusy(false));
                      }}
                    />
                    <input
                      type="date"
                      defaultValue={p?.fecha ?? ''}
                      className="h-9 rounded-lg border border-white/10 bg-black/40 px-2 text-xs"
                      onBlur={(e) => {
                        const v = e.target.value;
                        if (v === (p?.fecha ?? '')) return;
                        setBusy(true);
                        void postJson(`/api/rrhh/captacion/candidato/${empleadoId}/parafiscales`, {
                          organismo: org,
                          estado: p?.estado ?? 'pendiente',
                          numero: p?.numero,
                          fecha: v,
                          soporte_path: p?.soporte_path,
                        })
                          .then(() => cargar())
                          .finally(() => setBusy(false));
                      }}
                    />
                  </div>
                  <input
                    placeholder="Ruta de soporte (worker-docs)"
                    defaultValue={p?.soporte_path ?? ''}
                    className="mt-2 h-9 w-full rounded-lg border border-white/10 bg-black/40 px-2 text-xs"
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v === (p?.soporte_path ?? '')) return;
                      setBusy(true);
                      void postJson(`/api/rrhh/captacion/candidato/${empleadoId}/parafiscales`, {
                        organismo: org,
                        estado: p?.estado ?? 'pendiente',
                        numero: p?.numero,
                        fecha: p?.fecha,
                        soporte_path: v,
                      })
                        .then(() => cargar())
                        .finally(() => setBusy(false));
                    }}
                  />
                  {p?.soporte_url ? (
                    <a href={p.soporte_url} className="mt-1 inline-block text-[11px] text-sky-300 underline" target="_blank" rel="noreferrer">
                      Ver soporte
                    </a>
                  ) : (
                    <p className="mt-1 text-[10px] text-zinc-600">Sin URL firmada; el archivo se carga en captación</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={`${card} mb-3`}>
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Asistencia</p>
            <Link
              href={hrefAsistenciaDiaria({ proyectoId: t.proyecto_id })}
              className="text-[11px] text-emerald-300"
            >
              Marcar hoy
            </Link>
          </div>
          <p className="mt-2 text-sm">
            Semana {sa.semana_inicio}: {sa.dias_laborables} d. lab. · {sa.dias_descanso} descanso · {sa.horas_extra} h extra
          </p>
          <div className="mt-3 space-y-2">
            {d.asistencia.ultimas_4.map((r) => (
              <div key={r.semana_inicio} className="rounded-xl bg-black/30 p-2">
                <p className="text-[11px] text-zinc-400">
                  {r.semana_inicio} · trab. {r.dias_trabajados} · aus. {r.dias_ausente} · fer. {r.dias_feriado} · noc. {r.horas_nocturnas}h
                </p>
                <div className="mt-1 flex gap-1">
                  {Object.entries(r.por_fecha).map(([fecha, est]) => (
                    <span
                      key={fecha}
                      title={`${fecha} ${ETIQUETA_ESTADO_ASISTENCIA[est]}`}
                      className="rounded px-1.5 py-0.5 text-[9px] uppercase text-zinc-300 bg-white/5"
                    >
                      {etiquetaDowIso(fecha).slice(0, 1)}
                    </span>
                  ))}
                  {Object.keys(r.por_fecha).length === 0 ? (
                    <span className="text-[10px] text-zinc-600">Sin marcas</span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </section>

        <FormaCobroLiquidacionFicha empleadoId={empleadoId} />
        <EgresoFichaTrabajador empleadoId={empleadoId} />

        <section className={`${card} mb-3`} data-ficha-recibos>
          <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Recibos de pago</p>
          <Link
            href={'/rrhh/liquidaciones/' + empleadoId}
            className="mt-2 inline-block text-[11px] text-emerald-300 underline"
          >
            Liquidación: vacaciones, utilidades, prestaciones o paquete →
          </Link>
          {(d.recibos ?? []).length === 0 ? (
            <p className="mt-2 text-xs text-zinc-600">Sin recibos generados (se emiten al aprobar la nómina).</p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-xs">
              {(d.recibos ?? []).map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-black/30 px-2 py-1.5">
                  <span className="text-zinc-400">{r.semana_inicio ?? '—'}</span>
                  <span className="uppercase text-[10px] text-zinc-300">{r.estado}</span>
                  <span className="font-mono text-emerald-300">USD {Number(r.neto_usd).toFixed(2)}</span>
                  {r.pdf_url ? (
                    <a href={r.pdf_url} className="text-sky-300 underline" target="_blank" rel="noreferrer">
                      PDF
                    </a>
                  ) : null}
                  {r.observacion_nota ? <span className="text-amber-300">Obs.</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={`${card}`}>
          <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">Historial de captación</p>
          <ol className="mt-2 space-y-1.5 text-xs text-zinc-300">
            {d.historial.length === 0 ? <li className="text-zinc-600">Sin etapas registradas</li> : null}
            {d.historial.map((h, i) => (
              <li key={`${h.created_at}-${i}`}>
                <span className="font-semibold">{ETIQUETA_ETAPA[h.etapa as EtapaCandidato] ?? h.etapa}</span>
                <span className="text-zinc-500"> · {new Date(h.created_at).toLocaleDateString('es-VE')}</span>
                {h.nota ? <p className="text-zinc-500">{h.nota}</p> : null}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
