'use client';

import { etiquetaTipoSangre } from '@/lib/registro/tipoSangre';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BancoEntidad, PlantillasEditor } from './PlantillasYBancoEntidad';
import { AccionesCompartir, BorradoresIA, CompartirMasivo } from './ReclutamientoExtra';
import { EditorPostulacion } from './EditorPostulacion';

type Entidad = { id: string; nombre: string };
type Proyecto = { id: string; nombre: string; entidad_id: string | null };
type Enlace = { id: string; token: string; tipo: 'general' | 'cargo' | 'entidad_tipo'; entidad_id?: string | null; entidad_nombre?: string | null; obra_nombre?: string | null; proyecto_id?: string | null; categoria?: string | null; tipo_personal?: string | null; tipo_personal_nombre?: string | null; vence_el?: string | null; vencido?: boolean; cargo_codigo: string | null; cargo_nombre: string | null; etiqueta: string | null; activo: boolean; usos: number; url: string; created_at: string };
type Resumen = { id: string; cedula: string; nombre_completo: string; telefono: string | null; cargo_codigo: string; cargo_nombre: string; familia: string; puntaje: number; puntaje_max: number; porcentaje: number; estado: string; empleado_id: string | null; empleado_existente_id: string | null; created_at: string; entidad_nombre?: string | null; tipo_personal?: string | null; formato?: string | null; colores_dominante?: string | null; motivo_rechazo?: string | null; categoria?: string | null; origen?: string | null; obra_nombre?: string | null; semaforo?: string | null; evaluado?: boolean; hoja_lista?: boolean; empleado_solicitud_id?: string | null; foto_url?: string | null };
type Familia = { familia: string; nombre: string; grupo: string };
type Cargo = { codigo: string; nombre: string; grupo: string; familia: string };
type Pregunta = { id: string; familia: string; categoria: 'tecnica' | 'seguridad' | 'actitud'; enunciado: string; opciones: string[]; correcta: number; orden: number; activa: boolean };

const ESTADO: Record<string, { t: string; c: string }> = {
  recibida: { t: 'Recibida', c: 'bg-sky-900/50 text-sky-200' },
  aprobada: { t: 'Aprobada', c: 'bg-emerald-900/50 text-emerald-200' },
  registrada: { t: 'Pasó a trabajador', c: 'bg-violet-900/50 text-violet-200' },
  vinculada: { t: 'Vinculada', c: 'bg-amber-900/50 text-amber-200' },
  rechazada: { t: 'Rechazada', c: 'bg-rose-900/50 text-rose-200' },
};
const CAT = { tecnica: 'Técnica', seguridad: 'Seguridad', actitud: 'Actitud' } as const;

const card = 'rounded-2xl border border-white/10 bg-zinc-900/60 p-4';
const inp = 'mt-1 block w-full min-h-[2.5rem] rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-zinc-100';
const btn = 'inline-flex min-h-[2.5rem] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold';

function fecha(s: string) {
  try {
    return new Date(s).toLocaleString('es-VE', { timeZone: 'America/Caracas', dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return s;
  }
}

export default function PostulacionesPanelClient() {
  const [tab, setTab] = useState<'postulaciones' | 'reprobados' | 'enlaces' | 'preguntas' | 'plantillas' | 'tests_empresa' | 'ia'>('postulaciones');
  const [entidades, setEntidades] = useState<Entidad[]>([]);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [enlaces, setEnlaces] = useState<Enlace[]>([]);
  const [posts, setPosts] = useState<Resumen[]>([]);
  const [familias, setFamilias] = useState<Familia[]>([]);
  const [cargos, setCargos] = useState<Cargo[]>([]);
  const [conteo, setConteo] = useState<Record<string, { activas: number; total: number }>>({});
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [sel, setSel] = useState<string | null>(null);
  const [filtro, setFiltro] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const r = await fetch('/api/rrhh/postulaciones', { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) {
        setError([j.error, j.hint].filter(Boolean).join(' — ') || 'No se pudo cargar.');
        return;
      }
      setError(null);
      setEnlaces(j.enlaces ?? []);
      setPosts(j.postulaciones ?? []);
      setFamilias(j.familias ?? []);
      setCargos(j.cargos ?? []);
      setConteo(j.preguntas_por_familia ?? {});
      setEntidades(j.entidades ?? []);
      setProyectos(j.proyectos ?? []);
    } finally {
      setCargando(false);
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const visibles = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    if (!f) return posts;
    return posts.filter((p) => [p.nombre_completo, p.cedula, p.cargo_nombre, p.cargo_codigo, p.estado].join(' ').toLowerCase().includes(f));
  }, [posts, filtro]);

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-28 text-zinc-100">
      <div className="mx-auto max-w-5xl px-4 pt-6">
        <Link href="/rrhh/trabajadores" className="mb-3 inline-flex text-xs font-semibold text-sky-300">← Trabajadores</Link>
        <h1 className="text-2xl font-bold">Postulaciones: hoja de vida y test</h1>
        <p className="mt-1 text-sm text-zinc-400">Genera el enlace para empleados y aspirantes, revisa las hojas de vida con su test por cargo y edita el banco de preguntas.</p>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {([['postulaciones', 'Postulaciones (' + posts.filter((p) => p.estado !== 'rechazada').length + ')'], ['reprobados', 'Reprobados (' + posts.filter((p) => p.estado === 'rechazada').length + ')'], ['enlaces', 'Enlaces'], ['preguntas', 'Banco de preguntas'], ['plantillas', 'Plantillas'], ['tests_empresa', 'Test por empresa'], ['ia', 'Tests con IA']] as const).map(([k, t]) => (
            <button key={k} type="button" onClick={() => { setTab(k); setSel(null); }} className={btn + ' border ' + (tab === k ? 'border-sky-300/70 bg-sky-600/40 text-white' : 'border-white/10 text-zinc-300')}>{t}</button>
          ))}
        </div>

        {error ? <p className="mt-4 rounded-xl border border-rose-400/30 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p> : null}
        {cargando ? <p className="mt-4 text-sm text-zinc-500">Cargando…</p> : null}

        {tab === 'enlaces' && !cargando ? <Enlaces enlaces={enlaces} cargos={cargos} familias={familias} conteo={conteo} entidades={entidades} proyectos={proyectos} recargar={cargar} /> : null}
        {tab === 'ia' && !cargando ? <BorradoresIA entidades={entidades} familias={familias} /> : null}
        {tab === 'plantillas' && !cargando ? <PlantillasEditor entidades={entidades} /> : null}
        {tab === 'tests_empresa' && !cargando ? <BancoEntidad entidades={entidades} familias={familias} /> : null}
        {tab === 'preguntas' && !cargando ? <Banco familias={familias} conteo={conteo} recargar={cargar} /> : null}
        {tab === 'reprobados' && !cargando ? (
          sel ? (
            <Detalle id={sel} cargos={cargos} entidades={entidades} proyectos={proyectos} volver={() => { setSel(null); void cargar(); }} />
          ) : (
            <div className="mt-4 space-y-2">
              <p className="text-sm text-zinc-400">Postulantes reprobados. Se conservan para revisarlos en el futuro; abre uno para reconsiderarlo.</p>
              <input className={inp} placeholder="Buscar reprobados por nombre, cédula o cargo" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
              {visibles.filter((p) => p.estado === 'rechazada').length === 0 ? <p className="text-sm text-zinc-500">No hay reprobados.</p> : null}
              {visibles.filter((p) => p.estado === 'rechazada').map((p) => (
                <button key={p.id} type="button" onClick={() => setSel(p.id)} className={card + ' block w-full text-left hover:bg-zinc-800/60'}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-white/5">
                          {p.foto_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.foto_url} alt="" className="h-full w-full object-cover" />
                          ) : null}
                        </span>
                        <span className="font-semibold">{p.nombre_completo}</span>
                      </span>
                    <span className="rounded-lg bg-rose-900/50 px-2 py-0.5 text-xs font-semibold text-rose-200">Reprobado</span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">{p.cedula} · {p.cargo_codigo} {p.cargo_nombre}{p.entidad_nombre ? ' · ' + p.entidad_nombre : ''}{p.obra_nombre ? ' · ' + p.obra_nombre : ''} · {fecha(p.created_at)}</p>
                  {p.origen === 'solicitud_personal' ? <p className="mt-1 text-xs"><span className="rounded bg-violet-900/50 px-1.5 py-0.5 font-semibold text-violet-200">Solicitud de personal</span></p> : null}
                  <p className="mt-1 text-sm">{p.origen === 'solicitud_personal' ? <>Test: <b>{p.evaluado ? (p.colores_dominante ? 'perfil ' + p.colores_dominante : 'evaluado') : 'pendiente'}</b>{p.semaforo ? ' · Semáforo ' + p.semaforo : ''}</> : <>Test: <b>{p.puntaje}/{p.puntaje_max}</b> ({Number(p.porcentaje).toFixed(0)} %){p.colores_dominante ? ' · Color: ' + p.colores_dominante : ''}</>}</p>
                  {p.motivo_rechazo ? <p className="mt-1 text-xs text-rose-200">Motivo: {p.motivo_rechazo}</p> : null}
                </button>
              ))}
            </div>
          )
        ) : null}

        {tab === 'postulaciones' && !cargando ? (
          sel ? (
            <Detalle id={sel} cargos={cargos} entidades={entidades} proyectos={proyectos} volver={() => { setSel(null); void cargar(); }} />
          ) : (
            <div className="mt-4 space-y-2">
              <input className={inp} placeholder="Buscar por nombre, cédula, cargo o estado" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
              {visibles.filter((p) => p.estado !== 'rechazada').length === 0 ? <p className="text-sm text-zinc-500">Todavía no hay postulaciones.</p> : null}
              {visibles.filter((p) => p.estado !== 'rechazada').map((p) => {
                const e = ESTADO[p.estado] ?? { t: p.estado, c: 'bg-zinc-800 text-zinc-200' };
                return (
                  <button key={p.id} type="button" onClick={() => setSel(p.id)} className={card + ' block w-full text-left hover:bg-zinc-800/60'}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">{p.nombre_completo}</span>
                      <span className={'rounded-lg px-2 py-0.5 text-xs font-semibold ' + e.c}>{e.t}</span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">{p.cedula} · {p.cargo_codigo} {p.cargo_nombre}{p.entidad_nombre ? ' · ' + p.entidad_nombre : ''}{p.obra_nombre ? ' · ' + p.obra_nombre : ''} · {fecha(p.created_at)}</p>
                    {p.origen === 'solicitud_personal' ? <p className="mt-1 text-xs"><span className="rounded bg-violet-900/50 px-1.5 py-0.5 font-semibold text-violet-200">Solicitud de personal</span>{p.hoja_lista ? <span className="ml-1 rounded bg-emerald-900/50 px-1.5 py-0.5 text-emerald-200">Hoja de vida lista</span> : null}</p> : null}
                    <p className="mt-1 text-sm">
                      {p.origen === 'solicitud_personal' ? <>Test: <b>{p.evaluado ? (p.colores_dominante ? 'perfil ' + p.colores_dominante : 'evaluado') : 'pendiente'}</b>{p.semaforo ? ' · Semáforo ' + p.semaforo : ''}</> : <>Test: <b>{p.puntaje}/{p.puntaje_max}</b> ({Number(p.porcentaje).toFixed(0)} %){p.colores_dominante ? ' · Color dominante: ' + p.colores_dominante : ''}</>}
                      {p.empleado_existente_id && !p.empleado_id ? <span className="ml-2 rounded bg-amber-900/50 px-1.5 py-0.5 text-xs text-amber-200">Ya es trabajador</span> : null}
                    </p>
                  </button>
                );
              })}
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}

function Enlaces({ enlaces, cargos, familias, conteo, entidades, proyectos, recargar }: { enlaces: Enlace[]; cargos: Cargo[]; familias: Familia[]; conteo: Record<string, { activas: number; total: number }>; entidades: Entidad[]; proyectos: Proyecto[]; recargar: () => Promise<void> }) {
  const [cargo, setCargo] = useState('');
  const [copiado, setCopiado] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [entidad, setEntidad] = useState('');
  const [tipoPersonal, setTipoPersonal] = useState('obrero');
  const [vence, setVence] = useState('');
  const [obra, setObra] = useState('');
  const [seleccion, setSeleccion] = useState<string[]>([]);

  const crearEntidad = async () => {
    setMsg(null);
    if (!entidad && !obra) { setMsg('Elige la empresa o la obra.'); return; }
    const r = await fetch('/api/rrhh/postulaciones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo: 'entidad_tipo', entidad_id: entidad || null, proyecto_id: obra || null, tipo_personal: tipoPersonal, categoria: tipoPersonal, vence_el: vence || null }) });
    const j = await r.json();
    if (!r.ok) setMsg([j.error, j.hint].filter(Boolean).join(' — ') || 'No se pudo crear.');
    await recargar();
  };
  const crear = async (tipo: 'general' | 'cargo') => {
    setMsg(null);
    const r = await fetch('/api/rrhh/postulaciones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo, cargo_codigo: cargo }) });
    const j = await r.json();
    if (!r.ok) setMsg(j.error ?? 'No se pudo crear.');
    await recargar();
  };
  const activar = async (e: Enlace) => {
    await fetch('/api/rrhh/postulaciones', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: e.id, activo: !e.activo }) });
    await recargar();
  };
  const copiar = async (e: Enlace) => {
    try {
      await navigator.clipboard.writeText(e.url);
      setCopiado(e.id);
      setTimeout(() => setCopiado(null), 2000);
    } catch {
      window.prompt('Copia el enlace:', e.url);
    }
  };
  const famDe = (cod: string | null) => cargos.find((x) => x.codigo === cod)?.familia;

  return (
    <div className="mt-4 space-y-3">
      <div className={card}>
        <p className="font-semibold">Crear enlace por empresa, obra y categoría</p>
        <p className="mt-1 text-xs text-zinc-400">Quien abra el enlace solo ve los cargos de esa categoría, y su postulación queda asignada a esa empresa y obra. Ej.: Dimaquinas – Obreros. El RRHH de cada obra puede crear sus propios enlaces.</p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="text-xs text-zinc-400">Empresa
            <select className={inp} value={entidad} onChange={(e) => setEntidad(e.target.value)}>
              <option value="">Elige la empresa…</option>
              {entidades.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </label>
          <label className="text-xs text-zinc-400">Obra (opcional)
            <select className={inp} value={obra} onChange={(e) => { setObra(e.target.value); const pr = proyectos.find((x) => x.id === e.target.value); if (pr?.entidad_id) setEntidad(pr.entidad_id); }}>
              <option value="">Todas las obras</option>
              {proyectos.filter((x) => !entidad || !x.entidad_id || x.entidad_id === entidad || x.id === obra).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </label>
          <label className="text-xs text-zinc-400">Categoría
            <select className={inp} value={tipoPersonal} onChange={(e) => setTipoPersonal(e.target.value)}>
              <option value="obrero">Obreros</option>
              <option value="obrero_confianza">Obreros de confianza</option>
              <option value="empleado">Empleados</option>
              <option value="tecnico">Técnicos</option>
              <option value="oficina">Personal de oficina</option>
            </select>
          </label>
          <label className="text-xs text-zinc-400">Vence el (opcional)
            <input type="date" className={inp} value={vence} onChange={(e) => setVence(e.target.value)} />
          </label>
        </div>
        <button type="button" disabled={!entidad && !obra} className={btn + ' mt-3 bg-violet-600 text-white disabled:opacity-40'} onClick={() => void crearEntidad()}>+ Crear enlace de la empresa</button>
      </div>
      <div className={card}>
        <p className="font-semibold">Otros enlaces</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={btn + ' bg-sky-600 text-white'} onClick={() => void crear('general')}>+ Enlace general (la persona elige el cargo)</button>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
          <select className={inp} value={cargo} onChange={(e) => setCargo(e.target.value)}>
            <option value="">Enlace por cargo: elige el cargo…</option>
            {cargos.map((x) => <option key={x.codigo} value={x.codigo}>{x.codigo} · {x.nombre}</option>)}
          </select>
          <button type="button" disabled={!cargo} className={btn + ' bg-emerald-600 text-white disabled:opacity-40'} onClick={() => void crear('cargo')}>+ Crear enlace del cargo</button>
        </div>
        {msg ? <p className="mt-2 text-sm text-rose-300">{msg}</p> : null}
      </div>
      <CompartirMasivo enlaces={enlaces} seleccion={seleccion} setSeleccion={setSeleccion} />
      {enlaces.map((e) => {
        const fam = e.tipo === 'cargo' ? famDe(e.cargo_codigo) : null;
        return (
          <div key={e.id} className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4" checked={seleccion.includes(e.id)} onChange={(ev) => setSeleccion(ev.target.checked ? [...seleccion, e.id] : seleccion.filter((x) => x !== e.id))} aria-label="Seleccionar para compartir" />
              <p className="font-semibold">{e.tipo === 'entidad_tipo' ? (e.etiqueta || (e.entidad_nombre ?? '') + ' – ' + (e.tipo_personal_nombre ?? '')) : e.tipo === 'general' ? 'Enlace general' : e.cargo_codigo + ' · ' + (e.cargo_nombre ?? '')}</p>
              </label>
              <span className={'rounded-lg px-2 py-0.5 text-xs font-semibold ' + (e.activo && !e.vencido ? 'bg-emerald-900/50 text-emerald-200' : 'bg-zinc-800 text-zinc-400')}>{!e.activo ? 'Desactivado' : e.vencido ? 'Vencido' : 'Activo'}</span>
            </div>
            <p className="mt-1 break-all rounded-lg bg-zinc-950 p-2 font-mono text-xs text-sky-200">{e.url}</p>
            <p className="mt-1 text-xs text-zinc-500">
              Postulaciones recibidas: {e.usos}
              {fam ? ' · Test: ' + (familias.find((f) => f.familia === fam)?.nombre ?? fam) + ' (' + (conteo[fam]?.activas ?? 0) + ' preguntas)' : ''}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={btn + ' bg-sky-600 text-white'} onClick={() => void copiar(e)}>{copiado === e.id ? '✓ Copiado' : 'Copiar enlace'}</button>
              <a className={btn + ' border border-white/10 text-zinc-200'} href={e.url} target="_blank" rel="noreferrer">Abrir</a>
              <a className={btn + ' border border-emerald-400/30 text-emerald-200'} href={'https://wa.me/?text=' + encodeURIComponent('Hola, completa tu hoja de vida y el test aquí: ' + e.url)} target="_blank" rel="noreferrer">Compartir por WhatsApp</a>
              <AccionesCompartir e={e} />
              <button type="button" className={btn + ' border border-white/10 text-zinc-300'} onClick={() => void activar(e)}>{e.activo ? 'Desactivar' : 'Activar'}</button>
              <label className="flex items-center gap-1 text-xs text-zinc-400">Vence
                <input type="date" className="min-h-[2.5rem] rounded-xl border border-white/10 bg-zinc-950 px-2 text-xs text-zinc-100" value={e.vence_el ? String(e.vence_el).slice(0, 10) : ''} onChange={(ev) => void fetch('/api/rrhh/postulaciones', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: e.id, vence_el: ev.target.value || null }) }).then(() => recargar())} />
              </label>
            </div>
          </div>
        );
      })}
    </div>
  );
}

type DetalleResp = {
  postulacion: Resumen & {
    hoja_vida: Record<string, unknown>;
    respuestas: Array<{ pregunta_id: string; categoria: keyof typeof CAT; enunciado: string; opciones: string[]; elegida: number | null; correcta: number; acierto: boolean }>;
    detalle_puntaje: Record<string, { correctas: number; total: number }>;
    archivos: Array<{ tipo: string; nombre: string; url: string | null; mime: string }>;
    nota_rrhh: string | null;
  };
  empleado: { id: string; nombre_completo: string | null; cargo_codigo: string | null; estado: string | null } | null;
  auditoria?: Array<{ id: string; actor_id: string | null; accion: string; cambios: Array<{ campo: string; antes: unknown; despues: unknown }>; created_at: string }>;
  contrato_url?: string | null;
  tabulador?: Array<{ id: string; cargo_codigo: string; cargo_nombre: string | null; salario_base_mensual: number | null; salario_semanal: number | null }>;
};

function Detalle({ id, cargos, entidades, proyectos, volver }: { id: string; cargos: Cargo[]; entidades: Entidad[]; proyectos: Proyecto[]; volver: () => void }) {
  const [d, setD] = useState<DetalleResp | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [cargoReg, setCargoReg] = useState('');
  const [nota, setNota] = useState('');
  const [entidadReg, setEntidadReg] = useState('');
  const [modalidadReg, setModalidadReg] = useState('paquete');
  const [obraReg, setObraReg] = useState('');
  const [fechaReg, setFechaReg] = useState('');
  const [modalAprobar, setModalAprobar] = useState(false);
  const [editando, setEditando] = useState(false);
  const [contratoUrl, setContratoUrl] = useState<string | null>(null);
  const [salarioReg, setSalarioReg] = useState('');
  const [salarioCargo, setSalarioCargo] = useState('');
  const [justifSalario, setJustifSalario] = useState('');

  const cargar = useCallback(async () => {
    const r = await fetch('/api/rrhh/postulaciones/' + id, { cache: 'no-store' });
    const j = await r.json();
    if (r.ok) {
      setD(j);
      setNota(j.postulacion?.nota_rrhh ?? '');
      setCargoReg((c) => c || (cargos.find((x) => x.codigo === j.postulacion?.cargo_codigo && x.grupo === 'obra')?.codigo ?? ''));
      setEntidadReg((e) => e || (j.postulacion?.entidad_id ?? ''));
      setObraReg((o) => o || (j.postulacion?.proyecto_id ?? ''));
      setContratoUrl(j.contrato_url ?? null);
    } else setMsg(j.error);
  }, [id, cargos]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const accion = async (body: Record<string, unknown>) => {
    setMsg(null);
    const r = await fetch('/api/rrhh/postulaciones/' + id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) setMsg(j.error ?? 'No se pudo completar la acción.');
    else if (j.empleado_id) {
      setModalAprobar(false);
      setMsg([j.nomina === 'entidad' ? 'Listo. Se creó el trabajador y su ficha, y quedó en la nómina de la entidad (obrero de confianza).' : 'Listo. Se creó el trabajador y su ficha, y quedó en la nómina de la obra.', j.contrato_url ? 'Contrato generado.' : '', j.contrato_error ? 'Contrato: ' + j.contrato_error : '', j.contrato_omitido ?? ''].filter(Boolean).join(' '));
      if (j.contrato_url) setContratoUrl(j.contrato_url);
    }
    await cargar();
  };

  if (!d) return <p className="mt-4 text-sm text-zinc-500">{msg ?? 'Cargando…'}</p>;
  const p = d.postulacion;
  const hv = p.hoja_vida as {
    datosPersonales?: Record<string, string>;
    contacto?: Record<string, string>;
    formacion?: Array<Record<string, string>>;
    cursos?: string;
    experiencia?: Array<Record<string, string>>;
    referencias?: Array<Record<string, string>>;
    habilidades?: string;
    disponibilidad?: string;
  };
  const dp = hv.datosPersonales ?? {};
  const ct = hv.contacto ?? {};
  const asp = cargos.find((x) => x.codigo === p.cargo_codigo);
  const esObra = asp?.grupo === 'obra';
  const esConfianza = (p as { categoria?: string | null }).categoria === 'obrero_confianza';
  const yaTrabajador = !!p.empleado_existente_id || (!!d.empleado && p.estado !== 'registrada');
  const e = ESTADO[p.estado] ?? { t: p.estado, c: 'bg-zinc-800' };

  return (
    <div className="mt-4 space-y-3">
      <button type="button" onClick={volver} className="text-xs font-semibold text-sky-300">← Volver a la lista</button>
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-white/15 bg-white/5">
              {(p as { foto_url?: string | null }).foto_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={(p as { foto_url?: string | null }).foto_url!} alt={'Foto de ' + p.nombre_completo} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[10px] text-zinc-500">Sin foto</div>
              )}
            </div>
            <h2 className="text-xl font-bold">{p.nombre_completo}</h2>
          </div>
          <span className={'rounded-lg px-2 py-0.5 text-xs font-semibold ' + e.c}>{e.t}</span>
        </div>
        <p className="text-sm text-zinc-400">{p.cedula} · Aspira a: {p.cargo_codigo} {p.cargo_nombre} · {fecha(p.created_at)}</p>
        {(p as { entidad_id?: string | null }).entidad_id || (p as { formato?: string | null }).formato ? (
          <p className="mt-1 text-xs text-zinc-400">
            {(p as { entidad_nombre?: string | null }).entidad_nombre ? 'Empresa: ' + (p as { entidad_nombre?: string | null }).entidad_nombre + ' · ' : ''}
            {(p as { formato?: string | null }).formato === 'gaceta' ? 'Hoja de vida de obrero (formato fijo Gaceta Oficial)' : (p as { formato?: string | null }).formato === 'plantilla' ? 'Hoja de vida con plantilla' : (p as { formato?: string | null }).formato === 'empleado' ? 'Hoja de vida de empleado' : ''}
            {(p as { categoria?: string | null }).categoria === 'obrero_confianza' ? ' · Obrero de confianza' : ''}
            {(p as { consentimiento_biometrico?: boolean }).consentimiento_biometrico ? ' · Autorizó el uso de su imagen facial para asistencia' + ((p as { consentimiento_biometrico_at?: string | null }).consentimiento_biometrico_at ? ' (' + fecha((p as { consentimiento_biometrico_at?: string }).consentimiento_biometrico_at!) + ')' : '') : ''}
          </p>
        ) : null}
        {(p as { origen?: string }).origen === 'solicitud_personal' ? (
          <p className="mt-2 text-lg">
            Test: <b>{(p as { evaluado?: boolean }).evaluado ? 'evaluado' : 'pendiente'}</b>
            {(p as { perfil_color?: string | null }).perfil_color ? ' · Perfil ' + (p as { perfil_color?: string | null }).perfil_color : ''}
            {(p as { semaforo?: string | null }).semaforo ? ' · Semáforo ' + (p as { semaforo?: string | null }).semaforo : ''}
            {(p as { obra_nombre?: string | null }).obra_nombre ? <span className="text-sm text-zinc-400"> · Obra: {(p as { obra_nombre?: string | null }).obra_nombre}</span> : null}
            {(p as { hoja_lista?: boolean }).hoja_lista ? <span className="ml-2 rounded bg-emerald-900/50 px-1.5 py-0.5 text-xs text-emerald-200">Hoja de vida lista</span> : null}
          </p>
        ) : (
          <p className="mt-2 text-lg">Test: <b>{p.puntaje}/{p.puntaje_max}</b> ({Number(p.porcentaje).toFixed(0)} %)</p>
        )}
        <div className="mt-1 flex flex-wrap gap-2 text-xs">
          {Object.entries(p.detalle_puntaje ?? {}).map(([k, v]) => (
            <span key={k} className="rounded bg-zinc-800 px-2 py-0.5">{CAT[k as keyof typeof CAT] ?? k}: {v.correctas}/{v.total}</span>
          ))}
        </div>
        {d.empleado ? (
          <p className="mt-2 text-sm text-amber-200">
            {p.empleado_id ? 'Ficha vinculada' : 'Esta cédula ya está registrada'}: <Link className="underline" href={'/rrhh/trabajadores/' + d.empleado.id}>{d.empleado.nombre_completo ?? d.empleado.id}</Link>
            {d.empleado.cargo_codigo ? ' (cargo ' + d.empleado.cargo_codigo + ')' : ''}
          </p>
        ) : null}
      </div>

      <div className={card}>
        <p className="font-semibold">Acciones</p>
        {(p as { origen?: string }).origen === 'solicitud_personal' ? (
          <div className="mt-2 space-y-2">
            <p className="text-xs text-zinc-400">Esta persona respondió por Solicitud de personal. La revisión, la aprobación o el rechazo y la contratación se hacen en Captación, sobre su mismo expediente.</p>
            <div className="flex flex-wrap gap-2">
              <Link className={btn + ' bg-emerald-600 text-white'} href={'/rrhh/captacion/' + (p as { empleado_solicitud_id?: string }).empleado_solicitud_id}>Abrir en Captación (revisar, aprobar, rechazar o contratar)</Link>
              <Link className={btn + ' border border-white/10 text-zinc-200'} href={'/rrhh/trabajadores/' + (p as { empleado_solicitud_id?: string }).empleado_solicitud_id}>Ver y editar su hoja de vida</Link>
              <Link className={btn + ' border border-white/10 text-zinc-200'} href="/rrhh/solicitud-personal">Solicitud de personal</Link>
            </div>
          </div>
        ) : (
        <>
        <div className="mt-2 flex flex-wrap gap-2">
          {p.estado !== 'registrada' && p.estado !== 'vinculada' && !yaTrabajador ? (
            <button type="button" className={btn + ' bg-emerald-600 text-white'} onClick={() => setModalAprobar(true)}>Aprobar y contratar</button>
          ) : (
            <button type="button" className={btn + ' bg-emerald-600 text-white'} onClick={() => void accion({ accion: 'aprobar' })}>Aprobar</button>
          )}
          {p.estado !== 'rechazada' ? <button type="button" className={btn + ' bg-rose-700 text-white'} onClick={() => { const m = window.prompt('Motivo del rechazo (opcional). El postulante quedará en «Reprobados» para revisarlo en el futuro.'); if (m !== null) void accion({ accion: 'rechazar', motivo: m }); }}>Reprobar</button> : (
            <button type="button" className={btn + ' bg-sky-600 text-white'} onClick={() => void accion({ accion: 'recibida' })}>Reconsiderar (volver a recibidas)</button>
          )}
          <button type="button" className={btn + ' border border-white/10 text-zinc-200'} onClick={() => setEditando(true)}>Editar datos</button>
          {contratoUrl ? <a className={btn + ' border border-violet-400/30 text-violet-200'} href={contratoUrl} target="_blank" rel="noreferrer">Ver contrato (PDF)</a> : null}
          {yaTrabajador ? (
            <button type="button" className={btn + ' bg-amber-600 text-white'} onClick={() => void accion({ accion: 'vincular', empleado_id: d.empleado?.id })}>Vincular hoja de vida a su registro</button>
          ) : null}
        </div>
        {!esObra && !yaTrabajador ? <p className="mt-2 text-xs text-zinc-500">Personal de oficina o técnico: se registra con código OFICINA y el cargo «{p.cargo_nombre}», y se liquida por la LOTTT.</p> : null}
        {esObra && !yaTrabajador && p.estado !== 'registrada' ? <p className="mt-2 text-xs text-zinc-500">Al pasarlo a trabajador elige la empresa y la modalidad (paquete o convención), como al momento del contrato. Se crea su ficha con la hoja de vida, el código de cargo, la empresa y la modalidad. El cálculo sigue haciendo ambos para comparar. Luego completa en la ficha la fecha de ingreso y el salario.</p> : null}
        <div className="mt-3 flex gap-2">
          <input className={inp} placeholder="Nota de RRHH" value={nota} onChange={(ev) => setNota(ev.target.value)} />
          <button type="button" className={btn + ' mt-1 border border-white/10'} onClick={() => void accion({ accion: 'nota', nota })}>Guardar nota</button>
        </div>
        </>
        )}
        {msg ? <p className="mt-2 text-sm text-sky-200">{msg}</p> : null}
      </div>

      {editando ? (
        <EditorPostulacion id={id} p={p as unknown as Parameters<typeof EditorPostulacion>[0]['p']} onCerrar={() => setEditando(false)} onGuardado={() => { setEditando(false); setMsg('Datos corregidos. El cambio quedó en el historial.'); void cargar(); }} />
      ) : null}

      {modalAprobar ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-3">
          <div className="mx-auto my-6 max-w-lg rounded-2xl border border-white/10 bg-zinc-900 p-4">
            <h3 className="text-lg font-bold">Aprobar y contratar a {p.nombre_completo}</h3>
            <p className="mt-1 text-xs text-zinc-400">Completa los datos del contrato. Se crea el trabajador, su ficha de liquidación{esObra ? ', el contrato' : ''} y queda en la nómina.</p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="text-xs text-zinc-400">Obra{esObra && !esConfianza ? ' *' : esConfianza ? ' (lugar de trabajo, opcional)' : ''}
                <select className={inp} value={obraReg} onChange={(ev) => { setObraReg(ev.target.value); const pr = proyectos.find((x) => x.id === ev.target.value); if (pr?.entidad_id && !entidadReg) setEntidadReg(pr.entidad_id); }}>
                  <option value="">Elige la obra…</option>
                  {proyectos.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                </select>
              </label>
              <label className="text-xs text-zinc-400">Empresa (entidad){esObra ? ' *' : ''}
                <select className={inp} value={entidadReg} onChange={(ev) => setEntidadReg(ev.target.value)}>
                  <option value="">Elige la empresa…</option>
                  {entidades.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                </select>
              </label>
              <label className="text-xs text-zinc-400">Fecha de ingreso *
                <input type="date" className={inp} value={fechaReg} onChange={(ev) => setFechaReg(ev.target.value)} />
              </label>
              {esObra ? (
                <label className="text-xs text-zinc-400">Cargo (código del tabulador) *
                  <select className={inp} value={cargoReg} onChange={(ev) => setCargoReg(ev.target.value)}>
                    <option value="">Elige el cargo…</option>
                    {cargos.filter((x) => x.grupo === 'obra').map((x) => <option key={x.codigo} value={x.codigo}>{x.codigo} · {x.nombre}</option>)}
                  </select>
                </label>
              ) : (
                <label className="text-xs text-zinc-400">Cargo<input className={inp} value={p.cargo_nombre} readOnly /></label>
              )}
              {esObra ? (
                <label className="text-xs text-zinc-400">Modalidad *
                  <select className={inp} value={modalidadReg} onChange={(ev) => setModalidadReg(ev.target.value)}>
                    <option value="paquete">Paquete</option>
                    <option value="convencion">Convención</option>
                  </select>
                </label>
              ) : (
                <p className="self-end text-xs text-zinc-400">Personal de oficina o técnico: se liquida por la LOTTT.</p>
              )}
            </div>
            {esObra ? (() => {
              const t = (d.tabulador ?? []).find((x) => x.cargo_codigo === cargoReg);
              const tab = t?.salario_base_mensual ?? null;
              const val = salarioCargo === cargoReg ? salarioReg : (tab != null ? String(tab) : '');
              const num = Number(String(val).replace(',', '.'));
              const distinto = val.trim() !== '' && Number.isFinite(num) && (tab == null || Math.abs(num - tab) >= 0.01);
              return (
                <div className="mt-2 rounded-lg bg-zinc-950 p-2 text-xs text-zinc-300">
                  <p>{t ? 'Salario del tabulador: ' + (tab != null ? tab.toLocaleString('es-VE') + ' mensual' : 'sin monto') + (t.salario_semanal != null ? ' · ' + t.salario_semanal.toLocaleString('es-VE') + ' semanal (referencia)' : '') : cargoReg ? 'Este cargo no tiene fila en el tabulador; el contrato no se podrá generar.' : 'Elige el cargo para ver el salario del tabulador.'}</p>
                  <label className="mt-2 block text-xs text-zinc-400">Salario mensual para contratar (puedes cambiarlo)
                    <input type="number" inputMode="decimal" step="0.01" min="0" className={inp} value={val} onChange={(ev) => { setSalarioCargo(cargoReg); setSalarioReg(ev.target.value); }} />
                  </label>
                  {distinto ? (
                    <label className="mt-2 block text-xs text-amber-200">Justificación del cambio de salario *
                      <input className={inp} value={justifSalario} onChange={(ev) => setJustifSalario(ev.target.value)} placeholder="Ej.: experiencia, acuerdo con el trabajador" />
                    </label>
                  ) : null}
                  {distinto ? <p className="mt-1 text-amber-200">El salario cambiado se guarda en la ficha, se usa en la nómina y aparece en el contrato. El cambio queda registrado.</p> : null}
                </div>
              );
            })() : null}
            {msg ? <p className="mt-2 text-sm text-rose-300">{msg}</p> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" disabled={!fechaReg || (esObra && ((!obraReg && !esConfianza) || !entidadReg || !cargoReg || !modalidadReg))} className={btn + ' bg-emerald-600 text-white disabled:opacity-40'} onClick={() => void accion({ accion: 'registrar', cargo_codigo: cargoReg, entidad_id: entidadReg || undefined, modalidad: esObra ? modalidadReg : undefined, proyecto_id: obraReg || undefined, fecha_ingreso: fechaReg, salario_mensual: esObra ? (salarioCargo === cargoReg ? salarioReg : undefined) : undefined, salario_justificacion: esObra ? justifSalario : undefined })}>Aprobar, crear trabajador y contrato</button>
              <button type="button" className={btn + ' border border-white/10 text-zinc-300'} onClick={() => setModalAprobar(false)}>Cancelar</button>
            </div>
          </div>
        </div>
      ) : null}

      <div className={card + ' text-sm'}>
        <p className="font-semibold">Hoja de vida</p>
        <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
          {[
            ['Nombres', (dp.nombres ?? '') + ' ' + (dp.apellidos ?? '')],
            ['Cédula', dp.cedula],
            ['Nacimiento', dp.fechaNacimiento],
            ['Estado civil', dp.estadoCivil],
            ['Nacionalidad', dp.nacionalidad],
            ['Dirección', dp.direccion],
            ['Teléfono', ct.telefono],
            ['Correo', ct.email],
            ['Emergencia', [ct.emergenciaNombre, ct.emergenciaTelefono].filter(Boolean).join(' · ')],
            ['Disponibilidad', hv.disponibilidad],
            ['Habilidades', hv.habilidades],
            ['Cursos', hv.cursos],
          ].map(([k, v]) => (
            <div key={k}><dt className="inline text-zinc-500">{k}: </dt><dd className="inline">{v || '—'}</dd></div>
          ))}
        </dl>
        <p className="mt-3 font-semibold">Formación</p>
        {(hv.formacion ?? []).length ? (hv.formacion ?? []).map((f, i) => <p key={i} className="text-zinc-300">• {[f.nivel, f.titulo, f.institucion, f.anio].filter(Boolean).join(' · ')}</p>) : <p className="text-zinc-500">—</p>}
        <p className="mt-3 font-semibold">Experiencia</p>
        {(hv.experiencia ?? []).length ? (hv.experiencia ?? []).map((x, i) => <p key={i} className="text-zinc-300">• {[x.cargo, x.empresa, [x.desde, x.hasta].filter(Boolean).join('–'), x.descripcion].filter(Boolean).join(' · ')}</p>) : <p className="text-zinc-500">—</p>}
        <p className="mt-3 font-semibold">Referencias</p>
        {(hv.referencias ?? []).length ? (hv.referencias ?? []).map((x, i) => <p key={i} className="text-zinc-300">• {[x.nombre, x.relacion, x.telefono].filter(Boolean).join(' · ')}</p>) : <p className="text-zinc-500">—</p>}
        <GacetaDetalle g={(hv as { gaceta?: Record<string, unknown> }).gaceta} />
        <PlantillaDetalle p={p as unknown as { respuestas_plantilla?: Record<string, string>; plantilla_snapshot?: Array<{ clave: string; etiqueta: string; base?: boolean }> }} />
        {p.archivos?.length ? (
          <div className="mt-3 flex flex-wrap gap-3">
            {p.archivos.map((a, i) => a.url ? (
              <a key={i} href={a.url} target="_blank" rel="noreferrer" className="text-sky-300 underline">
                {a.mime?.startsWith('image/') ? <img src={a.url} alt={a.tipo} className="mb-1 h-28 rounded-lg object-cover" /> : null}
                {a.tipo === 'foto' ? 'Foto' : a.tipo === 'selfie' ? 'Selfie (referencia facial)' : a.tipo === 'cedula' ? 'Cédula' : a.tipo === 'cv' ? 'Currículum' : 'Archivo adjunto'}
              </a>
            ) : null)}
          </div>
        ) : null}
      </div>

      {(p as { colores?: { dominante?: string | null; secundario?: string | null; porcentajes?: Record<string, number> } | null }).colores ? (() => {
        const c = (p as { colores?: { dominante?: string | null; secundario?: string | null; porcentajes?: Record<string, number> } }).colores!;
        const nom: Record<string, string> = { rojo: 'Rojo · Dominante', amarillo: 'Amarillo · Influyente', verde: 'Verde · Estable', azul: 'Azul · Concienzudo' };
        const col: Record<string, string> = { rojo: 'bg-rose-500', amarillo: 'bg-amber-400', verde: 'bg-emerald-500', azul: 'bg-sky-500' };
        return (
          <div className={card + ' text-sm'}>
            <p className="font-semibold">Test de los 4 colores (perfil tipo DISC)</p>
            <p className="mt-1">Color dominante: <b>{c.dominante ? nom[c.dominante] : '—'}</b>{c.secundario ? ' · Secundario: ' + nom[c.secundario] : ''}</p>
            <div className="mt-2 space-y-1">
              {['rojo', 'amarillo', 'verde', 'azul'].map((k) => (
                <div key={k} className="flex items-center gap-2 text-xs">
                  <span className="w-44">{nom[k]}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded bg-zinc-800"><div className={'h-full ' + col[k]} style={{ width: (c.porcentajes?.[k] ?? 0) + '%' }} /></div>
                  <span className="w-10 text-right">{c.porcentajes?.[k] ?? 0} %</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-zinc-500">Solo lo ve RRHH; el postulante no ve este resultado.</p>
          </div>
        );
      })() : null}

      {d.auditoria?.length ? (
        <div className={card + ' text-sm'}>
          <p className="font-semibold">Historial de cambios de RRHH</p>
          <ul className="mt-2 space-y-2 text-xs">
            {d.auditoria.map((a) => (
              <li key={a.id} className="rounded-lg bg-zinc-950 p-2">
                <p className="text-zinc-400">{fecha(a.created_at)} · {a.accion === 'editar' ? 'Edición de datos' : a.accion === 'rechazar' ? 'Reprobado' : a.accion === 'aprobar' ? 'Aprobado' : a.accion === 'recibida' ? 'Reconsiderado' : a.accion === 'registrar' ? 'Aprobado y contratado' : a.accion}{a.actor_id ? ' · usuario ' + a.actor_id.slice(0, 8) : ''}</p>
                {(a.cambios ?? []).map((c, i) => <p key={i}>{c.campo}: <span className="text-zinc-500">{c.antes == null || c.antes === '' ? '(vacío)' : String(c.antes)}</span> → <span className="text-zinc-100">{c.despues == null || c.despues === '' ? '(vacío)' : String(c.despues)}</span></p>)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className={card + ' text-sm'}>
        <p className="font-semibold">Respuestas del test</p>
        <ol className="mt-2 space-y-2">
          {(p.respuestas ?? []).map((x, i) => (
            <li key={x.pregunta_id} className={'rounded-xl border p-2 ' + (x.acierto ? 'border-emerald-400/30' : 'border-rose-400/30')}>
              <p className="text-xs text-zinc-500">{i + 1}. {CAT[x.categoria] ?? x.categoria}</p>
              <p className="font-semibold">{x.enunciado}</p>
              <p className={x.acierto ? 'text-emerald-300' : 'text-rose-300'}>Respondió: {x.elegida == null ? 'Sin responder' : x.opciones[x.elegida]}</p>
              {!x.acierto ? <p className="text-zinc-400">Correcta: {x.opciones[x.correcta]}</p> : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

type Borrador = { id?: string; familia: string; categoria: Pregunta['categoria']; enunciado: string; opciones: string[]; correcta: number; orden: number; activa: boolean };

function Banco({ familias, conteo, recargar }: { familias: Familia[]; conteo: Record<string, { activas: number; total: number }>; recargar: () => Promise<void> }) {
  const [fam, setFam] = useState(familias[0]?.familia ?? 'ayudante');
  const [pregs, setPregs] = useState<Pregunta[]>([]);
  const [edit, setEdit] = useState<Borrador | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    const r = await fetch('/api/rrhh/postulaciones/preguntas?familia=' + encodeURIComponent(fam), { cache: 'no-store' });
    const j = await r.json();
    setPregs(r.ok ? (j.preguntas ?? []) : []);
    if (!r.ok) setMsg(j.error);
  }, [fam]);
  useEffect(() => {
    void cargar();
    setEdit(null);
  }, [cargar]);

  const guardar = async () => {
    if (!edit) return;
    setMsg(null);
    const r = await fetch('/api/rrhh/postulaciones/preguntas', {
      method: edit.id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...edit, opciones: edit.opciones.map((o) => o.trim()).filter(Boolean) }),
    });
    const j = await r.json();
    if (!r.ok) {
      setMsg(j.error ?? 'No se pudo guardar.');
      return;
    }
    setEdit(null);
    await cargar();
    await recargar();
  };
  const alternar = async (p: Pregunta) => {
    await fetch('/api/rrhh/postulaciones/preguntas', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, activa: !p.activa }) });
    await cargar();
    await recargar();
  };
  const borrar = async (p: Pregunta) => {
    if (!window.confirm('¿Borrar esta pregunta?')) return;
    await fetch('/api/rrhh/postulaciones/preguntas?id=' + encodeURIComponent(p.id), { method: 'DELETE' });
    await cargar();
    await recargar();
  };

  const nueva = () => setEdit({ familia: fam, categoria: 'tecnica', enunciado: '', opciones: ['', '', '', ''], correcta: 0, orden: pregs.length + 1, activa: true });

  return (
    <div className="mt-4 space-y-3">
      <div className={card}>
        <label className="text-xs font-semibold text-zinc-400">Familia de cargos
          <select className={inp} value={fam} onChange={(e) => setFam(e.target.value)}>
            {familias.map((f) => <option key={f.familia} value={f.familia}>{f.nombre} ({conteo[f.familia]?.activas ?? 0} activas)</option>)}
          </select>
        </label>
        <button type="button" className={btn + ' mt-3 bg-sky-600 text-white'} onClick={nueva}>+ Nueva pregunta</button>
        {msg ? <p className="mt-2 text-sm text-rose-300">{msg}</p> : null}
      </div>

      {edit ? (
        <div className={card + ' space-y-2'}>
          <p className="font-semibold">{edit.id ? 'Editar pregunta' : 'Nueva pregunta'}</p>
          <select className={inp} value={edit.categoria} onChange={(e) => setEdit({ ...edit, categoria: e.target.value as Pregunta['categoria'] })}>
            {(['tecnica', 'seguridad', 'actitud'] as const).map((k) => <option key={k} value={k}>{CAT[k]}</option>)}
          </select>
          <textarea className={inp} rows={2} placeholder="Enunciado" value={edit.enunciado} onChange={(e) => setEdit({ ...edit, enunciado: e.target.value })} />
          <p className="text-xs text-zinc-500">Marca la opción correcta.</p>
          {edit.opciones.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="correcta" checked={edit.correcta === i} onChange={() => setEdit({ ...edit, correcta: i })} className="h-5 w-5" />
              <input className={inp} placeholder={'Opción ' + (i + 1)} value={o} onChange={(e) => setEdit({ ...edit, opciones: edit.opciones.map((x, j) => (j === i ? e.target.value : x)) })} />
              {edit.opciones.length > 2 ? <button type="button" className="text-xs text-rose-300" onClick={() => setEdit({ ...edit, opciones: edit.opciones.filter((_, j) => j !== i), correcta: edit.correcta >= i && edit.correcta > 0 ? edit.correcta - 1 : edit.correcta })}>Quitar</button> : null}
            </div>
          ))}
          {edit.opciones.length < 6 ? <button type="button" className="text-xs font-semibold text-sky-300" onClick={() => setEdit({ ...edit, opciones: [...edit.opciones, ''] })}>+ Opción</button> : null}
          <div className="flex gap-2">
            <button type="button" className={btn + ' bg-emerald-600 text-white'} onClick={() => void guardar()}>Guardar</button>
            <button type="button" className={btn + ' border border-white/10'} onClick={() => setEdit(null)}>Cancelar</button>
          </div>
        </div>
      ) : null}

      {pregs.map((p, i) => (
        <div key={p.id} className={card + (p.activa ? '' : ' opacity-50')}>
          <p className="text-xs text-zinc-500">{i + 1}. {CAT[p.categoria]}{p.activa ? '' : ' · inactiva'}</p>
          <p className="font-semibold">{p.enunciado}</p>
          <ul className="mt-1 text-sm">
            {p.opciones.map((o, k) => <li key={k} className={k === p.correcta ? 'text-emerald-300' : 'text-zinc-400'}>{k === p.correcta ? '✓ ' : '· '}{o}</li>)}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={btn + ' border border-white/10'} onClick={() => setEdit({ ...p, opciones: [...p.opciones] })}>Editar</button>
            <button type="button" className={btn + ' border border-white/10'} onClick={() => void alternar(p)}>{p.activa ? 'Desactivar' : 'Activar'}</button>
            <button type="button" className={btn + ' border border-rose-400/30 text-rose-300'} onClick={() => void borrar(p)}>Borrar</button>
          </div>
        </div>
      ))}
    </div>
  );
}

const SN = (v: unknown) => (v === 'si' ? 'Sí' : v === 'no' ? 'No' : '');

function GacetaDetalle({ g }: { g?: Record<string, unknown> }) {
  if (!g) return null;
  const o = (k: string) => ((g[k] && typeof g[k] === 'object' ? g[k] : {}) as Record<string, unknown>);
  const dp = o('datosPersonales');
  const ap = o('certificadoAntecedentesPenales');
  const ins = o('instruccionCapacitacion');
  const gr = o('actividadGremial');
  const me = o('antecedentesMedicos');
  const pm = o('pesoMedidas');
  const s = (v: unknown) => (typeof v === 'boolean' ? (v ? 'Sí' : 'No') : String(v ?? ''));
  const filas: Array<[string, string]> = [
    ['Nombres', [dp.primerNombre, dp.segundoNombre].map(s).filter(Boolean).join(' ')],
    ['Apellidos', [dp.primerApellido, dp.segundoApellido].map(s).filter(Boolean).join(' ')],
    ['Edad', s(dp.edad)],
    ['Lugar de nacimiento', s(dp.lugarNacimiento)],
    ['País de nacimiento', s(dp.paisNacimiento)],
    ['Teléfono de habitación', s(dp.telHabitacion)],
    ['Inscripción IVSS', SN(dp.inscripcionIvss)],
    ['Zurdo', SN(dp.zurdo)],
    ['Clase de visa', s(dp.claseVisa)],
    ['Validez visa hasta', s(dp.visaValidezHasta)],
    ['Antecedentes penales', SN(ap.antecedentesPenales)],
    ['Expedido por', s(ap.expedidoPor)],
    ['Lugar (antecedentes)', s(ap.lugar)],
    ['Fecha de expedición', s(ap.fechaExpedicion)],
    ['Sabe leer', SN(ins.sabeLeer)],
    ['Instrucción', [ins.instruccionPrimaria ? 'Primaria' : '', ins.instruccionSecundaria ? 'Secundaria' : '', ins.tecnica ? 'Técnica' : '', ins.superior ? 'Superior' : ''].filter(Boolean).join(', ')],
    ['Profesión u oficio actual', s(ins.profesionUOficioActual)],
    ['Actividad gremial', SN(gr.realizaActividad)],
    ['Federación / Sindicato / Gremio', s(gr.federacionSindicatoGremio)],
    ['Cargo gremial', s(gr.cargoQueEjerce)],
    ['Examen médico previo', SN(me.examenMedicoPrevio)],
    ['Efectuado por', s(me.efectuadoPor)],
    ['Fecha examen médico', s(me.fechaExamenMedico)],
    ['Tipo de sangre', etiquetaTipoSangre(s(me.tipoSangre))],
    ['Enfermedades padecidas', s(me.enfermedadesPadecidas)],
    ['Incapacidades', s(me.incapacidadesFisicasOFuncionales)],
    ['Peso / estatura', [pm.peso, pm.estatura].map(s).filter(Boolean).join(' / ')],
    ['Tallas', [pm.tallaCamisa ? 'Camisa ' + s(pm.tallaCamisa) : '', pm.tallaPantalon ? 'Pantalón ' + s(pm.tallaPantalon) : '', pm.tallaBragas ? 'Bragas ' + s(pm.tallaBragas) : '', pm.medidaBotas ? 'Botas ' + s(pm.medidaBotas) : ''].filter(Boolean).join(' · ')],
  ];
  const fam = Array.isArray(g.familiaresDependientes) ? (g.familiaresDependientes as Array<Record<string, unknown>>) : [];
  const trab = Array.isArray(g.trabajosPrevios) ? (g.trabajosPrevios as Array<Record<string, unknown>>) : [];
  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <p className="font-semibold">Hoja de vida de obrero (Gaceta Oficial)</p>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {filas.map(([k, v]) => (
          <div key={k}><dt className="inline text-zinc-500">{k}: </dt><dd className="inline">{v || '—'}</dd></div>
        ))}
      </dl>
      <p className="mt-3 font-semibold">Familiares dependientes</p>
      {fam.length ? fam.map((f, i) => <p key={i} className="text-zinc-300">• {[f.nombre, f.apellido, f.parentesco, f.fechaNacimiento, f.observaciones].map(s).filter(Boolean).join(' · ')}</p>) : <p className="text-zinc-500">—</p>}
      <p className="mt-3 font-semibold">Trabajos anteriores</p>
      {trab.length ? trab.map((x, i) => <p key={i} className="text-zinc-300">• {[x.empresaPatrono, x.lugar, x.oficioOCargo, x.duracion, x.fechaRetiro, x.motivoRetiro].map(s).filter(Boolean).join(' · ')}</p>) : <p className="text-zinc-500">—</p>}
    </div>
  );
}

function PlantillaDetalle({ p }: { p: { respuestas_plantilla?: Record<string, string>; plantilla_snapshot?: Array<{ clave: string; etiqueta: string; base?: boolean }> } }) {
  const resp = p.respuestas_plantilla ?? {};
  const snap = (p.plantilla_snapshot ?? []).filter((c) => !c.base && c.clave in resp);
  const otras = Object.keys(resp).filter((k) => !snap.some((c) => c.clave === k));
  if (!snap.length && !otras.length) return null;
  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <p className="font-semibold">Campos de la plantilla</p>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {snap.map((c) => (
          <div key={c.clave}><dt className="inline text-zinc-500">{c.etiqueta}: </dt><dd className="inline">{resp[c.clave]}</dd></div>
        ))}
        {otras.map((k) => (
          <div key={k}><dt className="inline text-zinc-500">{k}: </dt><dd className="inline">{resp[k]}</dd></div>
        ))}
      </dl>
    </div>
  );
}
