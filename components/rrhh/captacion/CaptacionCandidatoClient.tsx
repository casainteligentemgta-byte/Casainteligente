'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, FileText, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import SignedStorageImg from '@/components/storage/SignedStorageImg';
import { ETIQUETA_ETAPA, type EtapaCandidato } from '@/lib/rrhh/captacion/etapas';
import {
  ETIQUETA_TIPO_DOCUMENTO,
  TIPOS_DOCUMENTO_CAPTACION,
  type TipoDocumentoCaptacion,
} from '@/lib/rrhh/captacion/checklist';
import { hrefCaptacion, hrefRrhhHub } from '@/lib/rrhh/hrefSolicitudPersonal';
import { apiUrl } from '@/lib/http/apiUrl';
import { leerProyectoRrhhContexto } from '@/lib/rrhh/proyectoRrhhContexto';

type Props = { empleadoId: string };

type Doc = {
  tipo: TipoDocumentoCaptacion;
  estado: 'pendiente' | 'cargado' | 'validado';
  storage_path?: string | null;
  url?: string | null;
  origen?: 'hoja_vida' | 'captacion';
};

type Contratacion = {
  id: string;
  estado: string;
  categoria: string | null;
  fecha_inicio: string | null;
  contrato_id: string | null;
  proyecto_id: string | null;
};

type Parafiscal = { organismo: string; estado: string; numero: string | null };

type Detalle = {
  candidato: {
    id: string;
    nombre: string;
    cedula: string;
    whatsapp: string;
    oficio: string;
    entidad_nombre: string | null;
    obra_nombre: string | null;
    proyecto_id: string | null;
    entidad_id: string | null;
    recruitment_need_id: string | null;
    token_registro: string | null;
    foto_url: string | null;
    estatus_evaluacion: string | null;
    semaforo: string | null;
    perfil_color?: string | null;
  };
  etapa: EtapaCandidato;
  transiciones: EtapaCandidato[];
  puede_aprobar: boolean;
  checklist: { completo: boolean; validados: number; cargados: number; total: number };
  documentos: Doc[];
  contrataciones: Contratacion[];
  parafiscales: Parafiscal[];
  evaluaciones: Array<{ id: string; usado_at: string | null; completado?: boolean }>;
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const btn = 'inline-flex min-h-[2.75rem] items-center justify-center rounded-xl px-3 py-2 text-xs font-semibold';

export default function CaptacionCandidatoClient({ empleadoId }: Props) {
  const search = useSearchParams();
  const mod = (search.get('proyecto_modulo') ?? leerProyectoRrhhContexto() ?? '').trim();
  const [d, setD] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [busy, setBusy] = useState(false);
  const [categoria, setCategoria] = useState<'CALIFICADO' | 'AYUDANTE'>('AYUDANTE');
  const [fechaInicio, setFechaInicio] = useState(() => new Date().toISOString().slice(0, 10));
  const [resultadoAprobacion, setResultadoAprobacion] = useState<{
    url_contrato?: string;
    wa_me?: string;
    href_contratos?: string;
  } | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(apiUrl(`/api/rrhh/captacion/candidato/${empleadoId}`));
      const j = await res.json();
      if (!res.ok) throw new Error(j.hint || j.error || 'No se cargó el candidato');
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

  async function postJson(url: string, body: unknown) {
    setBusy(true);
    try {
      const res = await fetch(apiUrl(url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'No se pudo completar');
      toast.success(j.aviso || 'Listo');
      return j;
    } finally {
      setBusy(false);
    }
  }

  async function cambiarEtapa(etapa: EtapaCandidato) {
    await postJson(`/api/rrhh/captacion/candidato/${empleadoId}/etapa`, { etapa });
    await cargar();
  }

  async function validarDoc(tipo: TipoDocumentoCaptacion) {
    await postJson(`/api/rrhh/captacion/candidato/${empleadoId}/documentos`, { tipo, estado: 'validado' });
    await cargar();
  }

  async function subirDoc(tipo: TipoDocumentoCaptacion, file: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set('tipo', tipo);
      fd.set('file', file);
      const res = await fetch(apiUrl(`/api/rrhh/captacion/candidato/${empleadoId}/documentos`), {
        method: 'POST',
        body: fd,
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'No se subió');
      toast.success('Documento cargado');
      await cargar();
    } finally {
      setBusy(false);
    }
  }

  async function proponer() {
    const j = await postJson(`/api/rrhh/captacion/candidato/${empleadoId}/proponer`, {
      proyecto_id: d?.candidato.proyecto_id,
      entidad_id: d?.candidato.entidad_id,
      recruitment_need_id: d?.candidato.recruitment_need_id,
      categoria,
      fecha_inicio: fechaInicio,
    });
    if (j) await cargar();
  }

  async function decidir(accion: 'aprobar' | 'rechazar', contratacionId: string) {
    const j = await postJson(`/api/rrhh/captacion/contratacion/${contratacionId}/decidir`, { accion });
    if (accion === 'aprobar') {
      setResultadoAprobacion({
        url_contrato: j.url_contrato,
        wa_me: j.wa_me,
        href_contratos: j.href_contratos,
      });
    }
    await cargar();
  }

  const propuesta = d?.contrataciones.find((c) => c.estado === 'propuesto' || c.estado === 'aprobado');
  const contratada = d?.contrataciones.find((c) => c.estado === 'contratado');

  return (
    <div className="mx-auto max-w-3xl px-4 pb-28 pt-5">
      <Link href={hrefCaptacion({ proyectoModuloId: mod || null })} className="inline-flex items-center gap-1 text-xs text-zinc-400">
        <ArrowLeft className="h-3.5 w-3.5" /> Pipeline
      </Link>
      <RrhhSubnavEnlaces proyectoModuloId={mod || d?.candidato.proyecto_id || null} className="mt-3" />

      {cargando ? <p className="mt-6 text-sm text-zinc-500">Cargando…</p> : null}
      {error ? <p className="mt-4 text-sm text-amber-200">{error}</p> : null}

      {d ? (
        <div className="mt-4 space-y-4">
          <section className={`${card} flex gap-3`}>
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-white/5 sm:h-28 sm:w-28">
              {d.candidato.foto_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                /^https?:\/\//i.test(d.candidato.foto_url) ? (
                  <img src={d.candidato.foto_url} alt={'Foto de ' + (d.candidato.nombre || 'el candidato')} className="h-full w-full object-cover" />
                ) : (
                  <SignedStorageImg src={d.candidato.foto_url} alt={'Foto de ' + (d.candidato.nombre || 'el candidato')} className="h-full w-full object-cover" />
                )
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[10px] text-zinc-500">Sin foto</div>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-white">{d.candidato.nombre || 'Sin nombre'}</h1>
              <p className="text-xs text-zinc-400">
                CI {d.candidato.cedula || '—'} · {d.candidato.oficio || 'Sin oficio'}
              </p>
              <p className="text-[11px] text-zinc-500">
                {d.candidato.entidad_nombre || 'Empresa'} · {d.candidato.obra_nombre || 'Obra'}
              </p>
              <span className="mt-1 inline-block rounded-full border border-sky-400/30 bg-sky-950/40 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-100">
                {ETIQUETA_ETAPA[d.etapa]}
              </span>
            </div>
          </section>

          <section className={card}>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Avanzar etapa</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {d.transiciones.map((e) => (
                <button
                  key={e}
                  type="button"
                  disabled={busy}
                  onClick={() => void cambiarEtapa(e)}
                  className={`${btn} border border-white/10 text-zinc-200`}
                >
                  {ETIQUETA_ETAPA[e]}
                </button>
              ))}
            </div>
          </section>

          <section className={card}>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Evaluación</p>
            <p className="mt-1 text-sm text-zinc-300">
              {d.candidato.estatus_evaluacion === 'completado'
                ? `Presentada${d.candidato.perfil_color ? ` · perfil ${d.candidato.perfil_color}` : ''}${d.candidato.semaforo ? ` · semáforo ${d.candidato.semaforo}` : ''}`
                : 'Pendiente o no pedida'}
            </p>
            <Link href="/rrhh/evaluaciones" className="mt-2 inline-block text-xs font-semibold text-sky-300">
              Abrir evaluaciones
            </Link>
            {d.candidato.token_registro ? (
              <Link
                href={`/talento/evaluacion?token=${encodeURIComponent(d.candidato.token_registro)}`}
                className="ml-3 inline-block text-xs text-zinc-400"
              >
                Enlace del obrero
              </Link>
            ) : null}
          </section>

          <section className={card}>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              Documentos {d.checklist.validados + d.checklist.cargados}/{d.checklist.total} cargados
              {d.checklist.completo ? ' · completo' : ''}
            </p>
            <ul className="mt-3 space-y-3">
              {TIPOS_DOCUMENTO_CAPTACION.map((tipo) => {
                const item = d.documentos.find((x) => x.tipo === tipo);
                const estado = item?.estado ?? 'pendiente';
                return (
                  <li key={tipo} className="rounded-xl border border-white/10 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm text-white">{ETIQUETA_TIPO_DOCUMENTO[tipo]}</p>
                      <span className="text-[10px] font-bold uppercase text-zinc-400">{estado}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <label className={`${btn} cursor-pointer border border-white/10 text-zinc-200`}>
                        Subir
                        <input
                          type="file"
                          accept="image/jpeg,image/png,application/pdf"
                          className="hidden"
                          disabled={busy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void subirDoc(tipo, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {item?.url ? (
                        <>
                          <a href={item.url} target="_blank" rel="noopener noreferrer" className={`${btn} border border-sky-400/40 text-sky-200`}>
                            Ver
                          </a>
                          <a href={item.url} download target="_blank" rel="noopener noreferrer" className={`${btn} border border-white/10 text-zinc-200`}>
                            Descargar
                          </a>
                        </>
                      ) : null}
                      {item?.origen === 'hoja_vida' ? (
                        <span className="self-center text-[11px] text-zinc-500">Enviado con la hoja de vida</span>
                      ) : null}
                      {item?.storage_path ? (
                        <button
                          type="button"
                          disabled={busy || estado === 'validado'}
                          onClick={() => void validarDoc(tipo)}
                          className={`${btn} bg-emerald-800 text-white`}
                        >
                          Validar
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className={card}>
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Proponer contratación</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Luis (admin) aprueba; entonces se genera el contrato. No se envía WhatsApp ni correo.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <select
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as 'CALIFICADO' | 'AYUDANTE')}
              >
                <option value="AYUDANTE">Ayudante</option>
                <option value="CALIFICADO">Calificado</option>
              </select>
              <input
                type="date"
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white"
                value={fechaInicio}
                onChange={(e) => setFechaInicio(e.target.value)}
              />
            </div>
            <button
              type="button"
              disabled={busy || !d.checklist.completo}
              onClick={() => void proponer()}
              className={`${btn} mt-3 w-full bg-amber-700 text-white disabled:opacity-40`}
            >
              Proponer a administrador
            </button>
            {!d.checklist.completo ? (
              <p className="mt-2 text-[11px] text-zinc-500">Valida los 5 documentos para poder proponer.</p>
            ) : null}
          </section>

          {propuesta ? (
            <section className={card}>
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                Propuesta {propuesta.estado}
              </p>
              {d.puede_aprobar ? (
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decidir('aprobar', propuesta.id)}
                    className={`${btn} flex-1 bg-emerald-700 text-white`}
                  >
                    Aprobar y generar contrato
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void decidir('rechazar', propuesta.id)}
                    className={`${btn} border border-red-500/40 text-red-200`}
                  >
                    Rechazar
                  </button>
                </div>
              ) : (
                <p className="mt-2 text-xs text-amber-200">Esperando al administrador (Luis) para aprobar.</p>
              )}
            </section>
          ) : null}

          {resultadoAprobacion || contratada ? (
            <section className={card}>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">Contrato</p>
              <p className="mt-1 text-[11px] text-zinc-400">
                Envío manual: abre el enlace o WhatsApp tú mismo. Nada se manda solo.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {resultadoAprobacion?.url_contrato ? (
                  <a
                    href={resultadoAprobacion.url_contrato}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${btn} bg-sky-700 text-white`}
                  >
                    <FileText className="mr-1 h-3.5 w-3.5" /> Abrir contrato
                  </a>
                ) : null}
                {resultadoAprobacion?.wa_me ? (
                  <a
                    href={resultadoAprobacion.wa_me}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${btn} bg-emerald-800 text-white`}
                  >
                    <MessageCircle className="mr-1 h-3.5 w-3.5" /> wa.me (tú envías)
                  </a>
                ) : null}
                <Link
                  href={resultadoAprobacion?.href_contratos || '/rrhh/contratos-obra'}
                  className={`${btn} border border-white/10 text-zinc-200`}
                >
                  Ir a contratos de obra
                </Link>
              </div>
            </section>
          ) : null}

          {(d.parafiscales.length > 0 || contratada) && (
            <section className={card}>
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">IVSS / FAOV / INCES</p>
              <ul className="mt-2 space-y-2">
                {(['IVSS', 'FAOV', 'INCES'] as const).map((org) => {
                  const p = d.parafiscales.find((x) => x.organismo === org);
                  return (
                    <li key={org} className="flex items-center justify-between gap-2 text-sm text-zinc-200">
                      <span>{org}</span>
                      <select
                        className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs"
                        value={p?.estado ?? 'pendiente'}
                        disabled={busy}
                        onChange={(e) => {
                          void postJson(`/api/rrhh/captacion/candidato/${empleadoId}/parafiscales`, {
                            organismo: org,
                            estado: e.target.value,
                          }).then(() => cargar());
                        }}
                      >
                        <option value="pendiente">Pendiente</option>
                        <option value="inscrito">Inscrito</option>
                        <option value="no_aplica">No aplica</option>
                      </select>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <p className="text-center text-[11px] text-zinc-600">
            <Link href={hrefRrhhHub({ proyectoModuloId: mod || null })} className="underline">
              Volver al hub
            </Link>
          </p>
        </div>
      ) : null}
    </div>
  );
}
