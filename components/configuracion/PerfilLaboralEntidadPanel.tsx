'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';
import { CLASES_RIESGO_IVSS, type PerfilLaboralEntidad } from '@/lib/nomina/perfilLaboral';

const inputClass =
  'mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none transition focus:border-orange-500 focus:ring-1 focus:ring-orange-500/40';
const labelClass = 'block text-[10px] font-bold uppercase tracking-wide text-zinc-500';

type Form = {
  ivss_clase_riesgo: string;
  persona_juridica_privada: string;
  registro_mintra: string;
  registro_ivss_patrono: string;
  cuenta_faov: string;
  numero_aportante_inces: string;
  inces_aplica_override: string;
  lopcymat_tasa_pct: string;
  trabajadores_declarados: string;
};

type Defaults = {
  ivss_patronal: number;
  lopcymat_patronal: number;
  inces_min_trabajadores: number;
  inces_patronal: number;
};

function pct(fraccion: number | null | undefined): string {
  if (fraccion == null || !Number.isFinite(Number(fraccion))) return '';
  return String(Math.round(Number(fraccion) * 1e7) / 1e5).replace('.', ',');
}

function formDesdePerfil(p: PerfilLaboralEntidad | null): Form {
  return {
    // Sin clase guardada se muestra Máxima, que es la regla actual (11 %).
    ivss_clase_riesgo: p?.ivss_clase_riesgo ?? 'maxima',
    persona_juridica_privada: p?.persona_juridica_privada == null ? 'si' : p.persona_juridica_privada ? 'si' : 'no',
    registro_mintra: p?.registro_mintra ?? '',
    registro_ivss_patrono: p?.registro_ivss_patrono ?? '',
    cuenta_faov: p?.cuenta_faov ?? '',
    numero_aportante_inces: p?.numero_aportante_inces ?? '',
    inces_aplica_override: p?.inces_aplica_override == null ? '' : p.inces_aplica_override ? 'si' : 'no',
    lopcymat_tasa_pct: pct(p?.lopcymat_tasa),
    trabajadores_declarados: p?.trabajadores_declarados != null ? String(p.trabajadores_declarados) : '',
  };
}

export default function PerfilLaboralEntidadPanel({ entidadId }: { entidadId: string }) {
  const [guardado, setGuardado] = useState<Form | null>(null);
  const [form, setForm] = useState<Form>(formDesdePerfil(null));
  const [defaults, setDefaults] = useState<Defaults | null>(null);
  const [trabajadores, setTrabajadores] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(apiUrl(`/api/configuracion/entidades/${encodeURIComponent(entidadId)}/perfil-laboral`), {
        credentials: 'include',
        cache: 'no-store',
      });
      const j = (await res.json().catch(() => ({}))) as {
        perfil?: PerfilLaboralEntidad;
        defaults?: Defaults;
        trabajadores_sistema?: number | null;
        error?: string;
      };
      if (!res.ok) throw new Error(j.error ?? 'No se pudo cargar el perfil laboral.');
      const f = formDesdePerfil(j.perfil ?? null);
      setGuardado(f);
      setForm(f);
      setDefaults(j.defaults ?? null);
      setTrabajadores(j.trabajadores_sistema ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar el perfil laboral.');
    } finally {
      setCargando(false);
    }
  }, [entidadId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const cambios = useMemo(() => (guardado ? JSON.stringify(guardado) !== JSON.stringify(form) : false), [guardado, form]);
  const set = (k: keyof Form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function guardar() {
    setGuardando(true);
    try {
      const res = await fetch(apiUrl(`/api/configuracion/entidades/${encodeURIComponent(entidadId)}/perfil-laboral`), {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          persona_juridica_privada: form.persona_juridica_privada === 'no' ? false : true,
          inces_aplica_override: form.inces_aplica_override === '' ? null : form.inces_aplica_override === 'si',
        }),
      });
      const j = (await res.json().catch(() => ({}))) as { perfil?: PerfilLaboralEntidad; error?: string; hint?: string };
      if (!res.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' ') || 'No se pudo guardar.');
      const f = formDesdePerfil(j.perfil ?? null);
      setGuardado(f);
      setForm(f);
      toast.success('Perfil laboral guardado.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  if (cargando) return <p className="text-sm text-zinc-500">Cargando perfil laboral…</p>;
  if (error) {
    return <div className="rounded-xl border border-red-500/30 bg-red-950/25 px-4 py-3 text-sm text-red-200">{error}</div>;
  }

  const clase = CLASES_RIESGO_IVSS.find((c) => c.valor === form.ivss_clase_riesgo);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-bold text-white">Perfil laboral</h3>
        <p className="mt-1 text-xs text-zinc-400">
          Los datos del patrono que usa la nómina: la clase de riesgo IVSS y sus registros.
        </p>
      </div>

      <section className="space-y-3">
        <p className="text-sm font-semibold text-[#FFD60A]">Datos para el cálculo</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Clase de riesgo IVSS *</label>
            <select
              className={inputClass}
              value={form.ivss_clase_riesgo}
              onChange={(e) => set('ivss_clase_riesgo')(e.target.value)}
            >
              {CLASES_RIESGO_IVSS.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {c.etiqueta}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-zinc-500">
              Aporte patronal IVSS: {clase ? `${Math.round(clase.tasa * 100)} %` : '—'}. Por defecto, riesgo máximo (11 %).
            </p>
          </div>
          <div>
            <label className={labelClass}>¿Es persona jurídica privada? *</label>
            <select
              className={inputClass}
              value={form.persona_juridica_privada}
              onChange={(e) => set('persona_juridica_privada')(e.target.value)}
            >
              <option value="si">Sí</option>
              <option value="no">No</option>
            </select>
            <p className="mt-1 text-[11px] text-zinc-500">Dato informativo. «No» no cambia el cálculo del INCES; para no calcularlo usa la opción de INCES.</p>
          </div>
          <div>
            <label className={labelClass}>Tasa LOPCYMAT (%)</label>
            <input
              className={inputClass}
              inputMode="decimal"
              placeholder={defaults ? `Por defecto ${pct(defaults.lopcymat_patronal)} % (clase IV)` : 'Por defecto clase IV'}
              value={form.lopcymat_tasa_pct}
              onChange={(e) => set('lopcymat_tasa_pct')(e.target.value)}
            />
            <p className="mt-1 text-[11px] text-zinc-500">
              Vacío = tasa por defecto (construcción, clase IV, 4,99875 %). Ejemplos: instalaciones 3,44 %; venta al detal
              1,88125 %.
            </p>
          </div>
          <div>
            <label className={labelClass}>INCES patronal</label>
            <select
              className={inputClass}
              value={form.inces_aplica_override}
              onChange={(e) => set('inces_aplica_override')(e.target.value)}
            >
              <option value="">Automático</option>
              <option value="si">Aplica según el número de trabajadores</option>
              <option value="no">No aplica</option>
            </select>
            <p className="mt-1 text-[11px] text-zinc-500">
              Automático: {Math.round((defaults?.inces_patronal ?? 0.02) * 100)} % si la entidad es privada y tiene{' '}
              {defaults?.inces_min_trabajadores ?? 5} o más trabajadores
              {trabajadores != null ? ` (contados en el sistema: ${trabajadores})` : ''}.
            </p>
          </div>
          <div>
            <label className={labelClass}>Trabajadores declarados (INCES)</label>
            <input
              className={inputClass}
              inputMode="numeric"
              placeholder="Vacío = se cuentan desde el sistema"
              value={form.trabajadores_declarados}
              onChange={(e) => set('trabajadores_declarados')(e.target.value)}
            />
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div>
          <p className="text-sm font-semibold text-[#FFD60A]">Registros del patrono</p>
          <p className="text-xs text-zinc-500">Los números de registro no se verifican contra los entes.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Registro del Ministerio del Trabajo</label>
            <input className={inputClass} value={form.registro_mintra} onChange={(e) => set('registro_mintra')(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Registro IVSS del patrono</label>
            <input
              className={inputClass}
              value={form.registro_ivss_patrono}
              onChange={(e) => set('registro_ivss_patrono')(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Cuenta FAOV</label>
            <input className={inputClass} value={form.cuenta_faov} onChange={(e) => set('cuenta_faov')(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Número de aportante INCES</label>
            <input
              className={inputClass}
              value={form.numero_aportante_inces}
              onChange={(e) => set('numero_aportante_inces')(e.target.value)}
            />
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-4">
        {cambios ? <span className="mr-auto text-xs font-semibold text-amber-300">Cambios sin guardar</span> : null}
        <button
          type="button"
          disabled={!cambios || guardando}
          onClick={() => guardado && setForm(guardado)}
          className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-zinc-300 hover:bg-white/10 disabled:opacity-40"
        >
          Descartar
        </button>
        <button
          type="button"
          disabled={!cambios || guardando}
          onClick={() => void guardar()}
          className="rounded-xl bg-gradient-to-r from-orange-500 to-orange-700 px-5 py-2 text-sm font-bold text-white shadow-lg shadow-orange-900/30 hover:opacity-95 disabled:opacity-40"
        >
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </div>
  );
}
