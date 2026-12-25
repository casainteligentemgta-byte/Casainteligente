'use client';

/** Edición por RRHH de los datos de una postulación (para corregir errores del postulante). */

import { useState } from 'react';
import { btn, inp } from './ReclutamientoExtra';

type Obj = Record<string, unknown>;

const ETIQUETAS: Record<string, string> = {
  datosPersonales: 'Datos personales', contacto: 'Contacto', gaceta: 'Hoja del obrero', empleado: 'Hoja del empleado',
  formacion: 'Formación', experiencia: 'Experiencia', referencias: 'Referencias', familiaresDependientes: 'Familiares',
  trabajosPrevios: 'Trabajos anteriores', instruccionCapacitacion: 'Instrucción', certificadoAntecedentesPenales: 'Antecedentes penales',
  actividadGremial: 'Actividad gremial', antecedentesMedicos: 'Antecedentes médicos', pesoMedidas: 'Peso y medidas', salud: 'Salud',
};

function etiqueta(k: string): string {
  if (ETIQUETAS[k]) return ETIQUETAS[k];
  if (/^\d+$/.test(k)) return '#' + (Number(k) + 1);
  return k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

type Hoja = { ruta: string; grupo: string; valor: string };

function aplanar(v: unknown, ruta: string[], out: Hoja[]) {
  if (v == null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
    if (!ruta.length) return;
    out.push({ ruta: ruta.join('.'), grupo: ruta.slice(0, -1).map(etiqueta).join(' › '), valor: v == null ? '' : String(v) });
    return;
  }
  if (Array.isArray(v)) {
    v.forEach((x, i) => aplanar(x, [...ruta, String(i)], out));
    return;
  }
  if (typeof v === 'object') {
    for (const [k, x] of Object.entries(v as Obj)) {
      if (k === 'postulacion') continue;
      aplanar(x, [...ruta, k], out);
    }
  }
}

export function EditorPostulacion({ id, p, onGuardado, onCerrar }: {
  id: string;
  p: { nombre_completo: string; cedula: string; telefono: string | null; email: string | null; hoja_vida: Obj; respuestas_plantilla?: Record<string, string> | null; plantilla_snapshot?: Array<{ clave: string; etiqueta: string; base?: boolean }> | null };
  onGuardado: () => void;
  onCerrar: () => void;
}) {
  const [base, setBase] = useState({ nombre_completo: p.nombre_completo ?? '', cedula: p.cedula ?? '', telefono: p.telefono ?? '', email: p.email ?? '' });
  const hojas: Hoja[] = [];
  aplanar(p.hoja_vida ?? {}, [], hojas);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(hojas.map((h) => [h.ruta, h.valor])));
  const plantilla = Object.entries(p.respuestas_plantilla ?? {});
  const [rp, setRp] = useState<Record<string, string>>(() => ({ ...(p.respuestas_plantilla ?? {}) }));
  const [msg, setMsg] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const etqCampo = (k: string) => p.plantilla_snapshot?.find((c) => c.clave === k)?.etiqueta ?? k;

  const guardar = async () => {
    setGuardando(true);
    setMsg(null);
    const hoja: Record<string, string> = {};
    for (const h of hojas) if ((vals[h.ruta] ?? '') !== h.valor) hoja[h.ruta] = vals[h.ruta] ?? '';
    const respuestas_plantilla: Record<string, string> = {};
    for (const [k, v] of plantilla) if ((rp[k] ?? '') !== v) respuestas_plantilla[k] = rp[k] ?? '';
    try {
      const r = await fetch('/api/rrhh/postulaciones/' + id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accion: 'editar', cambios: { ...base, hoja, respuestas_plantilla } }),
      });
      const j = await r.json();
      if (!r.ok) { setMsg(j.error ?? 'No se pudo guardar.'); return; }
      if (j.sin_cambios) { setMsg('No hay cambios.'); return; }
      onGuardado();
    } finally {
      setGuardando(false);
    }
  };

  const grupos = new Map<string, Hoja[]>();
  for (const h of hojas) grupos.set(h.grupo || 'Otros', [...(grupos.get(h.grupo || 'Otros') ?? []), h]);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-3">
      <div className="mx-auto my-4 max-w-2xl rounded-2xl border border-white/10 bg-zinc-900 p-4 text-zinc-100">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold">Editar datos de la postulación</h3>
          <button type="button" className="text-sm text-zinc-400" onClick={onCerrar}>Cerrar</button>
        </div>
        <p className="mt-1 text-xs text-zinc-400">Corrige errores del postulante. Cada cambio queda registrado con quién lo hizo y qué cambió.</p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="text-xs text-zinc-400">Nombre completo<input className={inp} value={base.nombre_completo} onChange={(e) => setBase({ ...base, nombre_completo: e.target.value })} /></label>
          <label className="text-xs text-zinc-400">Cédula<input className={inp} value={base.cedula} onChange={(e) => setBase({ ...base, cedula: e.target.value })} /></label>
          <label className="text-xs text-zinc-400">Teléfono<input className={inp} value={base.telefono} onChange={(e) => setBase({ ...base, telefono: e.target.value })} /></label>
          <label className="text-xs text-zinc-400">Correo<input className={inp} value={base.email} onChange={(e) => setBase({ ...base, email: e.target.value })} /></label>
        </div>
        {Array.from(grupos.entries()).map(([g, hs]) => (
          <div key={g} className="mt-3">
            <p className="text-xs font-bold uppercase tracking-wide text-sky-300">{g}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {hs.map((h) => (
                <label key={h.ruta} className="text-xs text-zinc-400">{etiqueta(h.ruta.split('.').slice(-1)[0])}
                  <input className={inp} value={vals[h.ruta] ?? ''} onChange={(e) => setVals({ ...vals, [h.ruta]: e.target.value })} />
                </label>
              ))}
            </div>
          </div>
        ))}
        {plantilla.length ? (
          <div className="mt-3">
            <p className="text-xs font-bold uppercase tracking-wide text-sky-300">Campos de la plantilla</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {plantilla.map(([k]) => (
                <label key={k} className="text-xs text-zinc-400">{etqCampo(k)}
                  <input className={inp} value={rp[k] ?? ''} onChange={(e) => setRp({ ...rp, [k]: e.target.value })} />
                </label>
              ))}
            </div>
          </div>
        ) : null}
        {msg ? <p className="mt-2 text-sm text-amber-200">{msg}</p> : null}
        <div className="mt-4 flex gap-2">
          <button type="button" disabled={guardando} className={btn + ' bg-sky-600 text-white disabled:opacity-40'} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
          <button type="button" className={btn + ' border border-white/10 text-zinc-300'} onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}
