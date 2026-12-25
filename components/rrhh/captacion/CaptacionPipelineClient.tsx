'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, QrCode, RefreshCw, Search, UserRound, X } from 'lucide-react';
import RrhhSubnavEnlaces from '@/components/rrhh/RrhhSubnavEnlaces';
import { EnlaceInvitacionResultado } from '@/components/reclutamiento/EnlaceInvitacionResultado';
import { ETAPAS_CANDIDATO, ETIQUETA_ETAPA, type EtapaCandidato } from '@/lib/rrhh/captacion/etapas';
import { hrefCaptacion, hrefRrhhHub, hrefSolicitudPersonalObrero } from '@/lib/rrhh/hrefSolicitudPersonal';
import { apiUrl } from '@/lib/http/apiUrl';

type Entidad = { id: string; nombre: string | null };
type Proyecto = { id: string; nombre: string; entidad_id: string | null };
type Vacante = {
  id: string;
  oficio: string;
  cargo_codigo?: string | null;
  plazas: number;
  abierta: boolean;
  url: string | null;
  wa_me: string | null;
  obra_nombre: string | null;
  proyecto_id: string | null;
};
type Candidato = {
  id: string;
  nombre: string;
  cedula: string;
  oficio: string;
  cargo_codigo?: string | null;
  etapa: EtapaCandidato;
  entidad_id: string | null;
  obras: string[];
  foto_url?: string | null;
  cedula_foto_url?: string | null;
  obra_nombres?: string[];
  perfil_color?: string | null;
  semaforo?: string | null;
  hoja_lista?: boolean;
  solicitud_personal?: boolean;
  evaluacion?: string;
};

const card = 'rounded-2xl border border-white/[0.06] bg-white/[0.03] p-4';
const input = 'w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2.5 text-sm text-white';

export default function CaptacionPipelineClient() {
  const search = useSearchParams();
  const obraUrl = (search.get('proyecto_modulo') ?? search.get('proyecto') ?? '').trim();
  const [tab, setTab] = useState<'vacantes' | 'candidatos'>('candidatos');
  const [entidadId, setEntidadId] = useState('');
  const [obraId, setObraId] = useState(obraUrl);
  const [etapa, setEtapa] = useState('');
  const [oficio, setOficio] = useState('');
  const [q, setQ] = useState('');
  const [entidades, setEntidades] = useState<Entidad[]>([]);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [vacantes, setVacantes] = useState<Vacante[]>([]);
  const [candidatos, setCandidatos] = useState<Candidato[]>([]);
  const [qrVacante, setQrVacante] = useState<Vacante | null>(null);
  const [imagenAmpliada, setImagenAmpliada] = useState<{ url: string; titulo: string } | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setObraId(obraUrl);
  }, [obraUrl]);

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (obraId) p.set('proyecto_modulo', obraId);
    if (entidadId) p.set('entidad_id', entidadId);
    return p.toString();
  }, [obraId, entidadId]);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [v, c] = await Promise.all([
        fetch(apiUrl(`/api/rrhh/captacion/vacantes?${qs}`)),
        fetch(
          apiUrl(
            `/api/rrhh/captacion/pipeline?${qs}${etapa ? `&etapa=${encodeURIComponent(etapa)}` : ''}${oficio ? `&oficio=${encodeURIComponent(oficio)}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
          ),
        ),
      ]);
      const jv = await v.json();
      const jc = await c.json();
      if (!v.ok) throw new Error(jv.hint || jv.error || 'No se cargaron vacantes');
      if (!c.ok) throw new Error(jc.hint || jc.error || 'No se cargó el pipeline');
      setVacantes(jv.vacantes ?? []);
      setCandidatos(jc.candidatos ?? []);
      setEntidades((jv.entidades ?? jc.entidades ?? []) as Entidad[]);
      if (Array.isArray(jc.proyectos)) setProyectos(jc.proyectos as Proyecto[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar');
    } finally {
      setCargando(false);
    }
  }, [qs, etapa, oficio, q]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const porEtapa = useMemo(() => {
    const m = new Map<EtapaCandidato, number>();
    for (const c of candidatos) m.set(c.etapa, (m.get(c.etapa) ?? 0) + 1);
    return m;
  }, [candidatos]);

  const oficios = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of vacantes) {
      const codigo = (v.cargo_codigo ?? '').trim();
      const label = v.oficio.trim();
      if (codigo) m.set(codigo, label);
      else if (label) m.set(label, label);
    }
    for (const c of candidatos) {
      const codigo = (c.cargo_codigo ?? '').trim();
      const label = (c.oficio || codigo).trim();
      if (codigo) m.set(codigo, label);
      else if (label) m.set(label, label);
    }
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [vacantes, candidatos]);

  const obrasVisibles = useMemo(() => {
    if (!entidadId) return proyectos;
    return proyectos.filter((p) => !p.entidad_id || p.entidad_id === entidadId);
  }, [proyectos, entidadId]);

  const hayFiltros = Boolean(entidadId || obraId || etapa || oficio || q.trim());
  const limpiarFiltros = () => {
    setEntidadId('');
    setObraId('');
    setEtapa('');
    setOficio('');
    setQ('');
  };

  const nombreEntidad = entidades.find((e) => e.id === entidadId)?.nombre ?? entidadId;
  const nombreObra = proyectos.find((p) => p.id === obraId)?.nombre ?? obraId;

  return (
    <div className="mx-auto max-w-3xl px-4 pb-28 pt-5">
      <Link href={hrefRrhhHub({ proyectoModuloId: obraId || null })} className="inline-flex items-center gap-1 text-xs text-zinc-400">
        <ArrowLeft className="h-3.5 w-3.5" /> Hub RRHH
      </Link>
      <h1 className="mt-3 text-xl font-bold text-white">Captación y contratación</h1>
      <p className="mt-1 text-xs text-zinc-500">
        Un enlace/QR por vacante; el contrato solo tras aprobación del administrador.
      </p>
      <RrhhSubnavEnlaces proyectoModuloId={obraId || null} className="mt-4" />

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setTab('candidatos')}
          className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${tab === 'candidatos' ? 'border-sky-400/60 bg-sky-600/40 text-white' : 'border-white/10 text-zinc-300'}`}
        >
          Candidatos
        </button>
        <button
          type="button"
          onClick={() => setTab('vacantes')}
          className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${tab === 'vacantes' ? 'border-violet-400/60 bg-violet-600/40 text-white' : 'border-white/10 text-zinc-300'}`}
        >
          Vacantes / QR
        </button>
      </div>

      <div className="mt-3 space-y-2">
        <select className={input} value={entidadId} onChange={(e) => setEntidadId(e.target.value)} aria-label="Empresa">
          <option value="">Todas las empresas</option>
          {entidades.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre || e.id}
            </option>
          ))}
        </select>
        <select className={input} value={obraId} onChange={(e) => setObraId(e.target.value)} aria-label="Obra">
          <option value="">Todas las obras</option>
          {obrasVisibles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </select>
        {tab === 'candidatos' ? (
          <>
            <select className={input} value={oficio} onChange={(e) => setOficio(e.target.value)} aria-label="Oficio">
              <option value="">Todos los oficios</option>
              {oficios.map(([valor, etiqueta]) => (
                <option key={valor} value={valor}>
                  {etiqueta}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                className={`${input} pl-9`}
                placeholder="Buscar nombre o cédula"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
              <button
                type="button"
                onClick={() => setEtapa('')}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold ${!etapa ? 'border-white/40 bg-white/10 text-white' : 'border-white/10 text-zinc-400'}`}
              >
                Todas
              </button>
              {ETAPAS_CANDIDATO.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setEtapa(e)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold ${etapa === e ? 'border-sky-400/50 bg-sky-600/30 text-white' : 'border-white/10 text-zinc-400'}`}
                >
                  {ETIQUETA_ETAPA[e]}
                  {porEtapa.get(e) ? ` ${porEtapa.get(e)}` : ''}
                </button>
              ))}
            </div>
          </>
        ) : null}

        {hayFiltros ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="text-zinc-500">Filtros activos:</span>
            {entidadId ? (
              <button type="button" onClick={() => setEntidadId('')} className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-950/50 px-2.5 py-0.5 text-sky-100">
                Empresa: {nombreEntidad} <X className="h-3 w-3" />
              </button>
            ) : null}
            {obraId ? (
              <button type="button" onClick={() => setObraId('')} className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-950/50 px-2.5 py-0.5 text-violet-100">
                Obra: {nombreObra} <X className="h-3 w-3" />
              </button>
            ) : null}
            {oficio ? (
              <button type="button" onClick={() => setOficio('')} className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-zinc-100">
                Oficio: {oficio} <X className="h-3 w-3" />
              </button>
            ) : null}
            {etapa ? (
              <button type="button" onClick={() => setEtapa('')} className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-zinc-100">
                Etapa: {ETIQUETA_ETAPA[etapa as EtapaCandidato] ?? etapa} <X className="h-3 w-3" />
              </button>
            ) : null}
            {q.trim() ? (
              <button type="button" onClick={() => setQ('')} className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-zinc-100">
                Búsqueda: «{q.trim()}» <X className="h-3 w-3" />
              </button>
            ) : null}
            <button type="button" onClick={limpiarFiltros} className="ml-1 font-semibold text-amber-300 underline">
              Limpiar filtros
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <p className="mt-4 rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 text-xs text-amber-100">{error}</p>
      ) : null}

      {tab === 'vacantes' ? (
        <div className="mt-4 space-y-3">
          <Link
            href={hrefSolicitudPersonalObrero({ proyectoModuloId: obraId || null })}
            className="block rounded-xl border border-violet-400/30 bg-violet-950/30 px-3 py-2.5 text-center text-xs font-semibold text-violet-100"
          >
            Nueva solicitud de personal
          </Link>
          {cargando ? <p className="text-sm text-zinc-500">Cargando vacantes…</p> : null}
          {!cargando && !vacantes.length ? (
            <p className="text-sm text-zinc-500">No hay vacantes. Crea una solicitud por oficio y cantidad.</p>
          ) : null}
          {vacantes.map((v) => (
            <article key={v.id} className={card}>
              <p className="text-sm font-semibold text-white">{v.oficio}</p>
              <p className="text-xs text-zinc-500">
                {v.obra_nombre || 'Obra'} · {v.plazas} plaza{v.plazas === 1 ? '' : 's'} · {v.abierta ? 'Abierta' : 'Cerrada'}
              </p>
              {v.url ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setQrVacante(qrVacante?.id === v.id ? null : v)}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-800 px-3 py-2 text-[11px] font-semibold text-white"
                  >
                    <QrCode className="h-3.5 w-3.5" /> QR y enlace
                  </button>
                  {v.wa_me ? (
                    <a
                      href={v.wa_me}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-emerald-800 px-3 py-2 text-[11px] font-semibold text-white"
                    >
                      WhatsApp (abrir tú)
                    </a>
                  ) : null}
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-zinc-500">Sin token de captación todavía.</p>
              )}
              {qrVacante?.id === v.id && v.url ? (
                <div className="mt-3">
                  <EnlaceInvitacionResultado
                    onboardingUrl={v.url}
                    nombreCandidato="Postulante"
                    titulo="Enlace público de la vacante (compártelo a mano)"
                  />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs text-zinc-500">{candidatos.length} persona{candidatos.length === 1 ? '' : 's'} (cédula única)</p>
            <button type="button" onClick={() => void cargar()} className="text-zinc-400" aria-label="Recargar">
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
          {cargando ? <p className="text-sm text-zinc-500">Cargando candidatos…</p> : null}
          {!cargando && !candidatos.length ? (
            <div className="space-y-2">
              <p className="text-sm text-zinc-500">Nadie en el pool con estos filtros.</p>
              {hayFiltros ? (
                <button
                  type="button"
                  onClick={limpiarFiltros}
                  className="rounded-xl border border-amber-400/40 bg-amber-950/40 px-3 py-2 text-xs font-semibold text-amber-100"
                >
                  Ver todas las obras y empresas (limpiar filtros)
                </button>
              ) : null}
            </div>
          ) : null}
          {candidatos.map((c) => (
            <div key={c.id} className={`${card} flex items-center gap-3`}>
              <div className="flex shrink-0 items-center gap-2">
                {c.foto_url ? (
                  <button
                    type="button"
                    onClick={() => setImagenAmpliada({ url: c.foto_url!, titulo: 'Foto de ' + (c.nombre || 'postulante') })}
                    className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-white/15 bg-sky-950/60"
                    title="Ver foto"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.foto_url} alt={'Foto de ' + (c.nombre || 'postulante')} className="h-full w-full object-cover" />
                  </button>
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-sky-950/60 text-sky-200">
                    <UserRound className="h-5 w-5" />
                  </div>
                )}
                {c.cedula_foto_url ? (
                  <button
                    type="button"
                    onClick={() => setImagenAmpliada({ url: c.cedula_foto_url!, titulo: 'Cédula de ' + (c.nombre || 'postulante') })}
                    className="group relative h-10 w-14 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/40"
                    title="Ver cédula en grande"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.cedula_foto_url} alt={'Cédula de ' + (c.nombre || 'postulante')} className="h-full w-full object-cover transition group-hover:scale-105" />
                    <span className="absolute inset-x-0 bottom-0 bg-black/65 text-center text-[8px] font-bold uppercase text-zinc-200">CI</span>
                  </button>
                ) : null}
              </div>
              <Link
                href={hrefCaptacion({ proyectoModuloId: obraId || null, candidatoId: c.id })}
                className="flex min-w-0 flex-1 items-center gap-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{c.nombre || 'Sin nombre'}</p>
                  <p className="truncate text-[11px] text-zinc-500">
                    {c.cedula || 'Sin cédula'} · {c.oficio || 'Sin oficio'}
                    {c.obra_nombres?.length ? ` · ${c.obra_nombres.join(', ')}` : c.obras.length > 1 ? ` · ${c.obras.length} obras` : ''}
                  </p>
                  <p className="mt-1 flex flex-wrap gap-1 text-[10px] font-bold uppercase">
                    {c.solicitud_personal ? <span className="rounded-full bg-violet-900/50 px-2 py-0.5 text-violet-200">Solicitud de personal</span> : null}
                    {c.hoja_lista ? <span className="rounded-full bg-emerald-900/50 px-2 py-0.5 text-emerald-200">Hoja de vida lista</span> : null}
                    {c.evaluacion === 'hecha' ? (
                      <span className="rounded-full bg-amber-900/40 px-2 py-0.5 text-amber-100">
                        Evaluado{c.perfil_color ? ` · perfil ${c.perfil_color}` : ''}{c.semaforo ? ` · semáforo ${c.semaforo}` : ''}
                      </span>
                    ) : null}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-300">
                  {ETIQUETA_ETAPA[c.etapa]}
                </span>
              </Link>
            </div>
          ))}
        </div>
      )}

      {imagenAmpliada ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setImagenAmpliada(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-zinc-950 p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="truncate text-sm font-semibold text-white">{imagenAmpliada.titulo}</p>
              <div className="flex items-center gap-2">
                <a
                  href={imagenAmpliada.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-sky-400/40 px-2.5 py-1 text-xs font-semibold text-sky-200"
                >
                  Abrir original
                </a>
                <button
                  type="button"
                  onClick={() => setImagenAmpliada(null)}
                  className="rounded-lg border border-white/15 p-1 text-zinc-300"
                  aria-label="Cerrar"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imagenAmpliada.url} alt={imagenAmpliada.titulo} className="max-h-[75vh] w-full rounded-xl object-contain" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
