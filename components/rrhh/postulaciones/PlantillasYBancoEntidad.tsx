'use client';

import { useCallback, useEffect, useState } from 'react';

type Entidad = { id: string; nombre: string };
type TipoCampo = 'texto' | 'texto_largo' | 'numero' | 'fecha' | 'lista' | 'archivo' | 'si_no' | 'formacion' | 'experiencia' | 'referencias' | 'documentos';
type Campo = { clave: string; etiqueta: string; tipo: TipoCampo; requerido: boolean; opciones?: string[]; nucleo?: boolean; base?: boolean; ayuda?: string };
type Pregunta = { id: string; familia: string; categoria: 'tecnica' | 'seguridad' | 'actitud'; enunciado: string; opciones: string[]; correcta: number; orden: number; activa: boolean };
type Familia = { familia: string; nombre: string; grupo: string };

const card = 'rounded-2xl border border-white/10 bg-zinc-900/60 p-4';
const inp = 'mt-1 block w-full min-h-[2.5rem] rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-zinc-100';
const btn = 'inline-flex min-h-[2.5rem] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold';

const NOMBRE_TIPO: Record<TipoCampo, string> = {
  texto: 'Texto', texto_largo: 'Texto largo', numero: 'Número', fecha: 'Fecha', lista: 'Lista de opciones', archivo: 'Archivo', si_no: 'Sí / No',
  formacion: 'Lista de estudios', experiencia: 'Lista de experiencias', referencias: 'Lista de referencias', documentos: 'Foto y documentos',
};
const NUEVOS: TipoCampo[] = ['texto', 'texto_largo', 'numero', 'fecha', 'lista', 'archivo', 'si_no'];

export function PlantillasEditor({ entidades }: { entidades: Entidad[] }) {
  const [entidad, setEntidad] = useState('');
  const [tipo, setTipo] = useState<'tecnico' | 'oficina'>('tecnico');
  const [campos, setCampos] = useState<Campo[]>([]);
  const [propia, setPropia] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!entidad && entidades[0]) setEntidad(entidades.find((e) => /dimaquinas/i.test(e.nombre))?.id ?? entidades[0].id);
  }, [entidades, entidad]);

  const cargar = useCallback(async () => {
    if (!entidad) return;
    setCargando(true);
    setMsg(null);
    const r = await fetch('/api/rrhh/postulaciones/plantillas?entidad_id=' + encodeURIComponent(entidad) + '&tipo=' + tipo, { cache: 'no-store' });
    const j = await r.json();
    setCargando(false);
    if (!r.ok) {
      setMsg([j.error, j.hint].filter(Boolean).join(' — '));
      return;
    }
    setCampos(j.campos ?? j.base ?? []);
    setPropia(!!j.propia);
  }, [entidad, tipo]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= campos.length) return;
    const c = [...campos];
    [c[i], c[j]] = [c[j], c[i]];
    setCampos(c);
  };
  const cambiar = (i: number, p: Partial<Campo>) => setCampos(campos.map((c, k) => (k === i ? { ...c, ...p } : c)));
  const agregar = () =>
    setCampos([...campos, { clave: 'c_' + Math.random().toString(36).slice(2, 10), etiqueta: '', tipo: 'texto', requerido: false }]);

  const guardar = async () => {
    setMsg(null);
    const r = await fetch('/api/rrhh/postulaciones/plantillas', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entidad_id: entidad, tipo, campos }),
    });
    const j = await r.json();
    if (!r.ok) setMsg([j.error, j.hint].filter(Boolean).join(' — ') || 'No se pudo guardar.');
    else {
      setMsg('Plantilla guardada.');
      setCampos(j.campos ?? campos);
      setPropia(true);
    }
  };
  const restaurar = async () => {
    if (!window.confirm('¿Volver a la plantilla base? Se pierden los cambios de esta empresa para este tipo.')) return;
    await fetch('/api/rrhh/postulaciones/plantillas?entidad_id=' + encodeURIComponent(entidad) + '&tipo=' + tipo, { method: 'DELETE' });
    await cargar();
    setMsg('Se restauró la plantilla base.');
  };

  const nombreEnt = entidades.find((e) => e.id === entidad)?.nombre ?? '';

  return (
    <div className="mt-4 space-y-3">
      <div className={card + ' text-sm'}>
        <p className="font-semibold">Plantillas de hoja de vida</p>
        <p className="mt-1 text-xs text-zinc-400">
          Cada empresa puede ajustar la hoja de vida de técnicos y de personal de oficina: agregar o quitar campos, marcarlos obligatorios, elegir el tipo y ordenarlos.
          Nombres, apellidos, cédula y teléfono no se pueden quitar. La hoja de vida de <b>obrero</b> es fija (formato de la Gaceta Oficial) e igual para todas las empresas; no se edita.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-xs text-zinc-400">Empresa
            <select className={inp} value={entidad} onChange={(e) => setEntidad(e.target.value)}>
              {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          </label>
          <label className="text-xs text-zinc-400">Tipo de personal
            <select className={inp} value={tipo} onChange={(e) => setTipo(e.target.value as 'tecnico' | 'oficina')}>
              <option value="tecnico">Técnicos</option>
              <option value="oficina">Personal de oficina</option>
            </select>
          </label>
        </div>
        <p className="mt-2 text-xs text-zinc-500">{nombreEnt} · {propia ? 'Plantilla propia de esta empresa' : 'Usa la plantilla base'}</p>
      </div>
      {msg ? <p className="rounded-xl border border-sky-400/30 bg-sky-950/30 p-2 text-sm text-sky-200">{msg}</p> : null}
      {cargando ? <p className="text-sm text-zinc-500">Cargando…</p> : null}
      {campos.map((c, i) => (
        <div key={c.clave} className={card + ' space-y-2'}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-500">{i + 1}. {NOMBRE_TIPO[c.tipo]}{c.nucleo ? ' · obligatorio fijo' : c.base ? ' · campo base' : ' · campo propio'}</span>
            <div className="flex gap-1">
              <button type="button" className={btn + ' border border-white/10'} onClick={() => mover(i, -1)} disabled={i === 0}>↑</button>
              <button type="button" className={btn + ' border border-white/10'} onClick={() => mover(i, 1)} disabled={i === campos.length - 1}>↓</button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">Etiqueta
              <input className={inp} value={c.etiqueta} onChange={(e) => cambiar(i, { etiqueta: e.target.value })} />
            </label>
            {!c.base ? (
              <label className="text-xs text-zinc-400">Tipo
                <select className={inp} value={c.tipo} onChange={(e) => cambiar(i, { tipo: e.target.value as TipoCampo })}>
                  {NUEVOS.map((t) => <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>)}
                </select>
              </label>
            ) : null}
          </div>
          {c.tipo === 'lista' ? (
            <label className="text-xs text-zinc-400">Opciones (una por línea)
              <textarea className={inp} rows={3} value={(c.opciones ?? []).join('\n')} onChange={(e) => cambiar(i, { opciones: e.target.value.split('\n') })} />
            </label>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input type="checkbox" checked={c.requerido || !!c.nucleo} disabled={!!c.nucleo} onChange={(e) => cambiar(i, { requerido: e.target.checked })} />
              Obligatorio
            </label>
            {!c.nucleo ? (
              <button type="button" className={btn + ' border border-rose-400/30 text-rose-300'} onClick={() => setCampos(campos.filter((_, k) => k !== i))}>Quitar campo</button>
            ) : null}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn + ' border border-sky-400/40 text-sky-200'} onClick={agregar}>+ Agregar campo</button>
        <button type="button" className={btn + ' bg-emerald-600 text-white'} onClick={() => void guardar()} disabled={!entidad}>Guardar plantilla</button>
        {propia ? <button type="button" className={btn + ' border border-white/10 text-zinc-300'} onClick={() => void restaurar()}>Volver a la base</button> : null}
      </div>
    </div>
  );
}

export function BancoEntidad({ entidades, familias }: { entidades: Entidad[]; familias: Familia[] }) {
  const [entidad, setEntidad] = useState('');
  const [fam, setFam] = useState(familias[0]?.familia ?? 'ayudante');
  const [pregs, setPregs] = useState<Pregunta[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Pregunta> | null>(null);

  useEffect(() => {
    if (!entidad && entidades[0]) setEntidad(entidades.find((e) => /dimaquinas/i.test(e.nombre))?.id ?? entidades[0].id);
  }, [entidades, entidad]);

  const cargar = useCallback(async () => {
    if (!entidad) return;
    const r = await fetch('/api/rrhh/postulaciones/preguntas-entidad?entidad_id=' + encodeURIComponent(entidad) + '&familia=' + encodeURIComponent(fam), { cache: 'no-store' });
    const j = await r.json();
    if (!r.ok) setMsg([j.error, j.hint].filter(Boolean).join(' — '));
    else setPregs(j.preguntas ?? []);
  }, [entidad, fam]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const llamar = async (url: string, init: RequestInit) => {
    setMsg(null);
    const r = await fetch(url, init);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg([j.error, j.hint].filter(Boolean).join(' — ') || 'No se pudo completar.');
    await cargar();
  };
  const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const guardar = async () => {
    if (!edit) return;
    const body = { ...edit, entidad_id: entidad, familia: fam };
    await llamar('/api/rrhh/postulaciones/preguntas-entidad', edit.id ? { ...json(body), method: 'PATCH' } : json(body));
    setEdit(null);
  };

  const activas = pregs.filter((p) => p.activa).length;

  return (
    <div className="mt-4 space-y-3">
      <div className={card + ' text-sm'}>
        <p className="font-semibold">Test propio por empresa</p>
        <p className="mt-1 text-xs text-zinc-400">Si la empresa tiene preguntas activas en una familia de cargo, sus enlaces usan esas preguntas. Si no, se usa el banco global.</p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-xs text-zinc-400">Empresa
            <select className={inp} value={entidad} onChange={(e) => setEntidad(e.target.value)}>
              {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          </label>
          <label className="text-xs text-zinc-400">Familia de cargo
            <select className={inp} value={fam} onChange={(e) => setFam(e.target.value)}>
              {familias.map((f) => <option key={f.familia} value={f.familia}>{f.nombre}</option>)}
            </select>
          </label>
        </div>
        <p className="mt-2 text-xs text-zinc-500">{activas ? 'Esta empresa usa ' + activas + ' pregunta(s) propia(s) en esta familia.' : 'Esta empresa usa el banco global en esta familia.'}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {pregs.length === 0 ? (
            <button type="button" className={btn + ' bg-sky-600 text-white'} onClick={() => void llamar('/api/rrhh/postulaciones/preguntas-entidad', json({ entidad_id: entidad, familia: fam, copiar_global: true }))}>Copiar el banco global para editarlo</button>
          ) : (
            <button type="button" className={btn + ' border border-white/10'} onClick={() => { if (window.confirm('¿Borrar las preguntas propias de esta familia y volver al banco global?')) void llamar('/api/rrhh/postulaciones/preguntas-entidad?entidad_id=' + encodeURIComponent(entidad) + '&familia=' + encodeURIComponent(fam) + '&todas=1', { method: 'DELETE' }); }}>Volver al banco global</button>
          )}
          <button type="button" className={btn + ' border border-emerald-400/30 text-emerald-200'} onClick={() => setEdit({ categoria: 'tecnica', enunciado: '', opciones: ['', ''], correcta: 0, orden: pregs.length + 1, activa: true })}>+ Pregunta propia</button>
        </div>
      </div>
      {msg ? <p className="rounded-xl border border-rose-400/30 bg-rose-950/30 p-2 text-sm text-rose-200">{msg}</p> : null}
      {edit ? (
        <div className={card + ' space-y-2'}>
          <div className="grid grid-cols-2 gap-2">
            <select className={inp} value={edit.categoria} onChange={(e) => setEdit({ ...edit, categoria: e.target.value as Pregunta['categoria'] })}>
              <option value="tecnica">Técnica</option>
              <option value="seguridad">Seguridad</option>
              <option value="actitud">Actitud</option>
            </select>
            <input className={inp} type="number" value={edit.orden ?? 0} onChange={(e) => setEdit({ ...edit, orden: Number(e.target.value) })} />
          </div>
          <textarea className={inp} rows={2} placeholder="Enunciado" value={edit.enunciado ?? ''} onChange={(e) => setEdit({ ...edit, enunciado: e.target.value })} />
          {(edit.opciones ?? []).map((o, i) => (
            <label key={i} className="flex items-center gap-2 text-sm">
              <input type="radio" checked={edit.correcta === i} onChange={() => setEdit({ ...edit, correcta: i })} />
              <input className={inp + ' mt-0'} value={o} placeholder={'Opción ' + (i + 1)} onChange={(e) => setEdit({ ...edit, opciones: (edit.opciones ?? []).map((x, k) => (k === i ? e.target.value : x)) })} />
            </label>
          ))}
          {(edit.opciones ?? []).length < 6 ? <button type="button" className="text-xs font-semibold text-sky-300" onClick={() => setEdit({ ...edit, opciones: [...(edit.opciones ?? []), ''] })}>+ Opción</button> : null}
          <div className="flex gap-2">
            <button type="button" className={btn + ' bg-emerald-600 text-white'} onClick={() => void guardar()}>Guardar</button>
            <button type="button" className={btn + ' border border-white/10'} onClick={() => setEdit(null)}>Cancelar</button>
          </div>
        </div>
      ) : null}
      {pregs.map((p, i) => (
        <div key={p.id} className={card + (p.activa ? '' : ' opacity-50')}>
          <p className="text-xs text-zinc-500">{i + 1}. {p.categoria}{p.activa ? '' : ' · inactiva'}</p>
          <p className="font-semibold">{p.enunciado}</p>
          <ul className="mt-1 text-sm">
            {p.opciones.map((o, k) => <li key={k} className={k === p.correcta ? 'text-emerald-300' : 'text-zinc-400'}>{k === p.correcta ? '✓ ' : '· '}{o}</li>)}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={btn + ' border border-white/10'} onClick={() => setEdit({ ...p, opciones: [...p.opciones] })}>Editar</button>
            <button type="button" className={btn + ' border border-white/10'} onClick={() => void llamar('/api/rrhh/postulaciones/preguntas-entidad', { ...json({ id: p.id, entidad_id: entidad, activa: !p.activa }), method: 'PATCH' })}>{p.activa ? 'Desactivar' : 'Activar'}</button>
            <button type="button" className={btn + ' border border-rose-400/30 text-rose-300'} onClick={() => void llamar('/api/rrhh/postulaciones/preguntas-entidad?id=' + p.id + '&entidad_id=' + encodeURIComponent(entidad), { method: 'DELETE' })}>Borrar</button>
          </div>
        </div>
      ))}
    </div>
  );
}
