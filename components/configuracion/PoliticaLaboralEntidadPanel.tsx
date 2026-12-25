'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiUrl } from '@/lib/http/apiUrl';
import {
  VEHICULOS_PRESTACIONES,
  criteriosDePolitica,
  politicaVigenteEn,
  type CriterioExtra,
  type PoliticaLaboral,
} from '@/lib/nomina/politicaLaboral';

const inputClass =
  'mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-zinc-600 outline-none transition focus:border-orange-500 focus:ring-1 focus:ring-orange-500/40';
const labelClass = 'block text-[10px] font-bold uppercase tracking-wide text-zinc-500';

type Defaults = {
  dias_utilidades: number;
  dias_utilidades_convencion: number;
  vacaciones_dias_base: number;
  vacaciones_tope_dias: number;
  bono_vacacional_dias_base: number;
  bono_vacacional_tope_dias: number;
  cestaticket_oficina_usd: number;
  cestaticket_obrero_mensual_ves: number;
  pensiones_piso_usd: number;
};

type Form = {
  vigente_desde: string;
  dias_utilidades: string;
  dias_utilidades_convencion: string;
  vacaciones_dias_base: string;
  vacaciones_tope_dias: string;
  bono_vacacional_dias_base: string;
  bono_vacacional_tope_dias: string;
  vehiculo_prestaciones: string;
  cestaticket_oficina_usd: string;
  cestaticket_obrero_mensual_ves: string;
  reposo_primeros_dias_sin_pago: string;
  base_utilidades: string;
  hora_extra_nocturna_multiplicada: string;
  pensiones_piso_usd: string;
  pensiones_prorrateo: string;
  pensiones_base: string;
  inces_base: string;
  criterios_extra: CriterioExtra[];
  notas: string;
};

const s = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));

function hoyIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formDesde(p: PoliticaLaboral | null, vigenteDesde?: string): Form {
  return {
    vigente_desde: vigenteDesde ?? p?.vigente_desde ?? hoyIso(),
    dias_utilidades: s(p?.dias_utilidades),
    dias_utilidades_convencion: s(p?.dias_utilidades_convencion),
    vacaciones_dias_base: s(p?.vacaciones_dias_base),
    vacaciones_tope_dias: s(p?.vacaciones_tope_dias),
    bono_vacacional_dias_base: s(p?.bono_vacacional_dias_base),
    bono_vacacional_tope_dias: s(p?.bono_vacacional_tope_dias),
    vehiculo_prestaciones: p?.vehiculo_prestaciones ?? '',
    cestaticket_oficina_usd: s(p?.cestaticket_oficina_usd),
    cestaticket_obrero_mensual_ves: s(p?.cestaticket_obrero_mensual_ves),
    reposo_primeros_dias_sin_pago: s(p?.reposo_primeros_dias_sin_pago),
    base_utilidades: p?.base_utilidades ?? '',
    hora_extra_nocturna_multiplicada:
      p?.hora_extra_nocturna_multiplicada == null ? '' : p.hora_extra_nocturna_multiplicada ? 'si' : 'no',
    pensiones_piso_usd: s(p?.pensiones_piso_usd),
    pensiones_prorrateo: p?.pensiones_prorrateo ?? '',
    pensiones_base: p?.pensiones_base ?? '',
    inces_base: p?.inces_base ?? '',
    criterios_extra: (p?.criterios_extra ?? []).map((c) => ({ ...c })),
    notas: p?.notas ?? '',
  };
}

function politicaDesdeForm(f: Form, entidadId: string): PoliticaLaboral {
  const n = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
  const veh = f.vehiculo_prestaciones;
  return {
    entidad_id: entidadId,
    vigente_desde: f.vigente_desde,
    dias_utilidades: n(f.dias_utilidades),
    dias_utilidades_convencion: n(f.dias_utilidades_convencion),
    vacaciones_dias_base: n(f.vacaciones_dias_base),
    vacaciones_tope_dias: n(f.vacaciones_tope_dias),
    bono_vacacional_dias_base: n(f.bono_vacacional_dias_base),
    bono_vacacional_tope_dias: n(f.bono_vacacional_tope_dias),
    vehiculo_prestaciones:
      veh === 'contabilidad_empleador' || veh === 'fideicomiso' || veh === 'fondo_prestaciones' ? veh : null,
    cestaticket_oficina_usd: n(f.cestaticket_oficina_usd),
    cestaticket_obrero_mensual_ves: n(f.cestaticket_obrero_mensual_ves),
    reposo_primeros_dias_sin_pago: n(f.reposo_primeros_dias_sin_pago),
    base_utilidades:
      f.base_utilidades === 'promedio_salario_normal_anual' || f.base_utilidades === 'ultimo_salario_normal'
        ? f.base_utilidades
        : null,
    hora_extra_nocturna_multiplicada:
      f.hora_extra_nocturna_multiplicada === '' ? null : f.hora_extra_nocturna_multiplicada === 'si',
    pensiones_piso_usd: n(f.pensiones_piso_usd),
    pensiones_prorrateo:
      f.pensiones_prorrateo === 'semanas_lunes' || f.pensiones_prorrateo === 'mensual_completo' ? f.pensiones_prorrateo : null,
    pensiones_base: f.pensiones_base === 'salario_mas_bonos' || f.pensiones_base === 'salario_normal' ? f.pensiones_base : null,
    inces_base: f.inces_base === 'salario_normal' || f.inces_base === 'salario_integral' ? f.inces_base : null,
    criterios_extra: f.criterios_extra,
    notas: f.notas || null,
  };
}

function fechaVe(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function Dato({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <p className={labelClass}>{label}</p>
      <p className="mt-0.5 text-sm text-white">{valor}</p>
    </div>
  );
}

export default function PoliticaLaboralEntidadPanel({ entidadId }: { entidadId: string }) {
  const [politicas, setPoliticas] = useState<PoliticaLaboral[]>([]);
  const [defaults, setDefaults] = useState<Defaults | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ base: Form; nueva: boolean } | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [vista, setVista] = useState<string | null>(null);

  const url = apiUrl(`/api/configuracion/entidades/${encodeURIComponent(entidadId)}/politica-laboral`);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const res = await fetch(url, { credentials: 'include', cache: 'no-store' });
      const j = (await res.json().catch(() => ({}))) as {
        politicas?: PoliticaLaboral[];
        defaults?: Defaults;
        migracion_pendiente?: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(j.error ?? 'No se pudo cargar la política laboral.');
      setPoliticas(j.politicas ?? []);
      setDefaults(j.defaults ?? null);
      setPendiente(Boolean(j.migracion_pendiente));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la política laboral.');
    } finally {
      setCargando(false);
    }
  }, [url]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const vigente = useMemo(() => politicaVigenteEn(politicas, hoyIso()), [politicas]);
  const mostrada = useMemo(
    () => (vista ? politicas.find((p) => p.vigente_desde === vista) ?? vigente : vigente),
    [vista, politicas, vigente],
  );
  const cambios = useMemo(
    () => (editando && form ? JSON.stringify(editando.base) !== JSON.stringify(form) : false),
    [editando, form],
  );

  function nuevaVigencia() {
    const base = formDesde(vigente ?? politicas[0] ?? null, hoyIso());
    setEditando({ base, nueva: true });
    setForm({ ...base, criterios_extra: base.criterios_extra.map((c) => ({ ...c })) });
  }

  function editarVigencia(p: PoliticaLaboral) {
    const base = formDesde(p);
    setEditando({ base, nueva: false });
    setForm({ ...base, criterios_extra: base.criterios_extra.map((c) => ({ ...c })) });
  }

  async function guardar() {
    if (!form) return;
    setGuardando(true);
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(politicaDesdeForm(form, entidadId)),
      });
      const j = (await res.json().catch(() => ({}))) as { error?: string; hint?: string };
      if (!res.ok) throw new Error([j.error, j.hint].filter(Boolean).join(' ') || 'No se pudo guardar.');
      toast.success('Política laboral guardada.');
      setVista(form.vigente_desde);
      setEditando(null);
      setForm(null);
      await cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  }

  async function eliminar(p: PoliticaLaboral) {
    if (!p.id) return;
    if (!window.confirm(`¿Eliminar la vigencia desde el ${fechaVe(p.vigente_desde)}?`)) return;
    const res = await fetch(`${url}?id=${encodeURIComponent(p.id)}`, { method: 'DELETE', credentials: 'include' });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      toast.error(j.error ?? 'No se pudo eliminar.');
      return;
    }
    toast.success('Vigencia eliminada.');
    setVista(null);
    await cargar();
  }

  if (cargando) return <p className="text-sm text-zinc-500">Cargando política laboral…</p>;
  if (error) {
    return <div className="rounded-xl border border-red-500/30 bg-red-950/25 px-4 py-3 text-sm text-red-200">{error}</div>;
  }

  const d = defaults;
  const set = (k: keyof Form) => (v: string) => setForm((f) => (f ? { ...f, [k]: v } : f));

  if (editando && form) {
    const campo = (k: keyof Form, label: string, placeholder: string) => (
      <div>
        <label className={labelClass}>{label}</label>
        <input
          className={inputClass}
          inputMode="decimal"
          placeholder={placeholder}
          value={String(form[k] ?? '')}
          onChange={(e) => set(k)(e.target.value)}
        />
      </div>
    );
    return (
      <div className="space-y-5">
        <div>
          <h3 className="text-base font-bold text-white">{editando.nueva ? 'Nueva vigencia' : 'Editar vigencia'}</h3>
          <p className="mt-1 text-xs text-zinc-400">
            Los campos vacíos conservan los valores actuales. Si ya existe una vigencia con la misma fecha, se actualiza.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Vigente desde *</label>
            <input
              type="date"
              className={inputClass}
              value={form.vigente_desde}
              disabled={!editando.nueva}
              onChange={(e) => set('vigente_desde')(e.target.value)}
            />
          </div>
          {campo('dias_utilidades', 'Días de utilidades (LOTTT / oficina)', `Actual: ${d?.dias_utilidades ?? 30}`)}
          {campo(
            'dias_utilidades_convencion',
            'Días de utilidades (convención, obreros)',
            `Actual: ${d?.dias_utilidades_convencion ?? 100}`,
          )}
          <div>
            <label className={labelClass}>Vehículo de prestaciones</label>
            <select
              className={inputClass}
              value={form.vehiculo_prestaciones}
              onChange={(e) => set('vehiculo_prestaciones')(e.target.value)}
            >
              <option value="">Sin especificar</option>
              {VEHICULOS_PRESTACIONES.map((v) => (
                <option key={v.valor} value={v.valor}>
                  {v.etiqueta}
                </option>
              ))}
            </select>
          </div>
          {campo('vacaciones_dias_base', 'Vacaciones: días base', `Actual: ${d?.vacaciones_dias_base ?? 15}`)}
          {campo('vacaciones_tope_dias', 'Vacaciones: tope de días', `Actual: ${d?.vacaciones_tope_dias ?? 30}`)}
          {campo('bono_vacacional_dias_base', 'Bono vacacional: días base', `Actual: ${d?.bono_vacacional_dias_base ?? 15}`)}
          {campo('bono_vacacional_tope_dias', 'Bono vacacional: tope de días', `Actual: ${d?.bono_vacacional_tope_dias ?? 30}`)}
        </div>

        <div className="space-y-3">
          <p className="text-sm font-semibold text-[#FFD60A]">Criterios</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {campo('cestaticket_oficina_usd', '1. Cestaticket de oficina (USD al mes, BCV del día de pago)', `Actual: ${d?.cestaticket_oficina_usd ?? 40}`)}
            {campo(
              'cestaticket_obrero_mensual_ves',
              '1. Cestaticket del obrero (Bs. al mes)',
              `Actual: ${s(d?.cestaticket_obrero_mensual_ves ?? 135188)}`,
            )}
            {campo('reposo_primeros_dias_sin_pago', '6. Salario durante reposo común: primeros días sin pago', 'Actual: 3')}
            <div>
              <label className={labelClass}>7. Base de utilidades</label>
              <select className={inputClass} value={form.base_utilidades} onChange={(e) => set('base_utilidades')(e.target.value)}>
                <option value="">Actual: promedio del salario normal del ejercicio</option>
                <option value="promedio_salario_normal_anual">Promedio del salario normal del ejercicio; vacaciones excluidas</option>
                <option value="ultimo_salario_normal">Último salario normal devengado</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>9. Recargos de horas extra nocturnas</label>
              <select
                className={inputClass}
                value={form.hora_extra_nocturna_multiplicada}
                onChange={(e) => set('hora_extra_nocturna_multiplicada')(e.target.value)}
              >
                <option value="">Actual: multiplicados (1,5 × 1,3 = 1,95)</option>
                <option value="si">Multiplicados: 1,5 × 1,3 = 1,95, más bono nocturno</option>
                <option value="no">Sumados: 50 % + 30 %</option>
              </select>
            </div>
            {campo('pensiones_piso_usd', '13. Piso del aporte de pensiones (USD por trabajador)', `Actual: ${d?.pensiones_piso_usd ?? 240}`)}
            <div>
              <label className={labelClass}>14. Base del aporte de pensiones</label>
              <select className={inputClass} value={form.pensiones_base} onChange={(e) => set('pensiones_base')(e.target.value)}>
                <option value="">Actual: salario normal + bonos no salariales</option>
                <option value="salario_mas_bonos">Salario normal + bonos no salariales</option>
                <option value="salario_normal">Solo salario normal</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>14. Prorrateo del piso de pensiones por período</label>
              <select
                className={inputClass}
                value={form.pensiones_prorrateo}
                onChange={(e) => set('pensiones_prorrateo')(e.target.value)}
              >
                <option value="">Por defecto: prorrateado por semana (confirmado)</option>
                <option value="semanas_lunes">Prorrateado: mensual × 12 ÷ 52 × semanas del período</option>
                <option value="mensual_completo">Piso mensual completo en cada período (sin prorratear)</option>
              </select>
              {form.pensiones_prorrateo === 'mensual_completo' ? (
                <p className="mt-1 text-[11px] text-amber-300">
                  Atención: con el piso mensual completo en una nómina semanal, el aporte de pensiones se cobra unas 4 veces
                  al mes. Revísalo con tu contador antes de usarlo.
                </p>
              ) : null}
            </div>
            <div>
              <label className={labelClass}>15. Base del INCES</label>
              <select className={inputClass} value={form.inces_base} onChange={(e) => set('inces_base')(e.target.value)}>
                <option value="">Actual: salario normal</option>
                <option value="salario_normal">Salario normal</option>
                <option value="salario_integral">Salario integral</option>
              </select>
            </div>
          </div>
          <p className="text-[11px] text-zinc-500">
            Los criterios 4, 7 y 9 quedan registrados en la política. La nómina semanal todavía no registra horas extra
            nocturnas por separado ni descuenta días de reposo, así que esos dos criterios no cambian el cálculo.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-[#FFD60A]">Otros criterios</p>
            <button
              type="button"
              onClick={() =>
                setForm((f) =>
                  f
                    ? {
                        ...f,
                        criterios_extra: [
                          ...f.criterios_extra,
                          { numero: (f.criterios_extra.at(-1)?.numero ?? 13) + 1, titulo: '', valor: '', base_legal: '' },
                        ],
                      }
                    : f,
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar criterio
            </button>
          </div>
          {form.criterios_extra.map((c, i) => {
            const upd = (k: keyof CriterioExtra, v: string) =>
              setForm((f) =>
                f
                  ? {
                      ...f,
                      criterios_extra: f.criterios_extra.map((x, j) =>
                        j === i ? { ...x, [k]: k === 'numero' ? Number(v) || 0 : v } : x,
                      ),
                    }
                  : f,
              );
            return (
              <div key={i} className="grid gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:grid-cols-[4rem_1fr_auto]">
                <input className={inputClass} inputMode="numeric" value={String(c.numero)} onChange={(e) => upd('numero', e.target.value)} aria-label="Número" />
                <div className="space-y-2">
                  <input className={inputClass} placeholder="Título" value={c.titulo} onChange={(e) => upd('titulo', e.target.value)} />
                  <input className={inputClass} placeholder="Qué decidió la empresa" value={c.valor} onChange={(e) => upd('valor', e.target.value)} />
                  <input className={inputClass} placeholder="Base legal" value={c.base_legal} onChange={(e) => upd('base_legal', e.target.value)} />
                </div>
                <button
                  type="button"
                  aria-label="Quitar criterio"
                  onClick={() =>
                    setForm((f) => (f ? { ...f, criterios_extra: f.criterios_extra.filter((_, j) => j !== i) } : f))
                  }
                  className="self-start rounded-lg p-2 text-zinc-500 hover:bg-white/10 hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>

        <div>
          <label className={labelClass}>Notas</label>
          <textarea className={inputClass} rows={2} value={form.notas} onChange={(e) => set('notas')(e.target.value)} />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-4">
          {cambios ? <span className="mr-auto text-xs font-semibold text-amber-300">Cambios sin guardar</span> : null}
          <button
            type="button"
            disabled={guardando}
            onClick={() => {
              setEditando(null);
              setForm(null);
            }}
            className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-zinc-300 hover:bg-white/10 disabled:opacity-40"
          >
            Descartar
          </button>
          <button
            type="button"
            disabled={guardando || (!cambios && !editando.nueva)}
            onClick={() => void guardar()}
            className="rounded-xl bg-gradient-to-r from-orange-500 to-orange-700 px-5 py-2 text-sm font-bold text-white shadow-lg shadow-orange-900/30 hover:opacity-95 disabled:opacity-40"
          >
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </div>
    );
  }

  const criterios = criteriosDePolitica(mostrada, {
    cestaticketOficinaUsd: d?.cestaticket_oficina_usd ?? 40,
    cestaticketObreroVes: d?.cestaticket_obrero_mensual_ves ?? 135188,
    pensionesPisoUsd: d?.pensiones_piso_usd ?? 240,
  });
  const veh = VEHICULOS_PRESTACIONES.find((v) => v.valor === mostrada?.vehiculo_prestaciones)?.etiqueta ?? 'Sin especificar';
  const val = (v: number | null | undefined, def: number | undefined) =>
    v != null ? String(v).replace('.', ',') : `${String(def ?? '').replace('.', ',')} (actual)`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-white">Política laboral</h3>
          <p className="mt-1 text-xs text-zinc-400">
            Los días, el vehículo de prestaciones y los criterios que decidió la empresa, cada vigencia desde su fecha.
          </p>
        </div>
        <button
          type="button"
          onClick={nuevaVigencia}
          disabled={pendiente}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-orange-700 px-4 py-2 text-sm font-bold text-white shadow-lg shadow-orange-900/30 hover:opacity-95 disabled:opacity-40"
        >
          <Plus className="h-4 w-4" /> Nueva vigencia
        </button>
      </div>

      {pendiente ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
          Falta aplicar la migración 460 para guardar políticas laborales. Mientras tanto se usan los valores actuales.
        </div>
      ) : null}

      <section className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-[#FFD60A]">
            {mostrada && vigente && mostrada.vigente_desde !== vigente.vigente_desde ? 'Vigencia seleccionada' : 'Política vigente'}
          </p>
          {mostrada ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => editarVigencia(mostrada)}
                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                Editar
              </button>
            </div>
          ) : null}
        </div>
        <p className="text-xs text-zinc-400">
          {mostrada
            ? `Vigente desde el ${fechaVe(mostrada.vigente_desde)}`
            : 'Sin política guardada: se usan los valores actuales.'}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Dato label="Días de utilidades (LOTTT / oficina)" valor={val(mostrada?.dias_utilidades, d?.dias_utilidades ?? 30)} />
          <Dato label="Vacaciones: días base" valor={val(mostrada?.vacaciones_dias_base, d?.vacaciones_dias_base ?? 15)} />
          <Dato
            label="Días de utilidades (convención, obreros)"
            valor={val(mostrada?.dias_utilidades_convencion, d?.dias_utilidades_convencion ?? 100)}
          />
          <Dato label="Bono vacacional: días base" valor={val(mostrada?.bono_vacacional_dias_base, d?.bono_vacacional_dias_base ?? 15)} />
          <Dato label="Vacaciones: tope de días" valor={val(mostrada?.vacaciones_tope_dias, d?.vacaciones_tope_dias ?? 30)} />
          <Dato
            label="Bono vacacional: tope de días"
            valor={val(mostrada?.bono_vacacional_tope_dias, d?.bono_vacacional_tope_dias ?? 30)}
          />
          <Dato label="Vehículo de prestaciones" valor={veh} />
        </div>
        <div className="space-y-3 border-t border-white/10 pt-3">
          {criterios.map((c, i) => (
            <div key={`${c.numero}-${i}`}>
              <p className="text-sm font-semibold text-zinc-100">
                {c.numero}. {c.titulo}
              </p>
              <p className="text-xs text-zinc-300">{c.valor}</p>
              {c.base_legal ? <p className="text-[11px] text-zinc-500">{c.base_legal}</p> : null}
            </div>
          ))}
        </div>
        {mostrada?.notas ? <p className="text-xs text-zinc-400">Notas: {mostrada.notas}</p> : null}
      </section>

      <section className="space-y-2">
        <p className="text-sm font-semibold text-[#FFD60A]">Historial de vigencias</p>
        {politicas.length === 0 ? (
          <p className="text-xs text-zinc-500">Todavía no hay vigencias.</p>
        ) : (
          <ul className="divide-y divide-white/10 rounded-xl border border-white/10">
            {politicas.map((p) => (
              <li key={p.id ?? p.vigente_desde} className="flex items-center justify-between gap-2 px-3 py-2">
                <button
                  type="button"
                  onClick={() => setVista(p.vigente_desde)}
                  className="text-left text-sm text-zinc-200 hover:text-white"
                >
                  Vigente desde el {fechaVe(p.vigente_desde)}
                  {vigente && p.vigente_desde === vigente.vigente_desde ? (
                    <span className="ml-2 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                      Vigente
                    </span>
                  ) : p.vigente_desde > hoyIso() ? (
                    <span className="ml-2 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
                      Futura
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  aria-label="Eliminar vigencia"
                  onClick={() => void eliminar(p)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/10 hover:text-red-300"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
