'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ETIQUETA_FRECUENCIA,
  ETIQUETA_TIPO,
  type BeneficioCatalogo,
  type FrecuenciaBeneficio,
  type Moneda,
  type TipoBeneficio,
} from '@/lib/rrhh/beneficiosConfianza';

type Entidad = { id: string; nombre: string };
type Trabajador = { id: string; nombre: string; cedula: string };

type Form = {
  id?: string;
  empleado_id: string | null;
  reemplaza_id: string | null;
  nombre: string;
  tipo: TipoBeneficio;
  valor: string;
  moneda: Moneda;
  frecuencia: FrecuenciaBeneficio;
  salarial: boolean;
  vigencia_desde: string;
  vigencia_hasta: string;
  activo: boolean;
};

const card = 'rounded-2xl border border-white/10 bg-zinc-900/60 p-4';
const inp = 'mt-1 block w-full min-w-0 min-h-[2.25rem] rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-sm text-zinc-100';
const btn = 'inline-flex min-h-[2.25rem] items-center justify-center rounded-lg px-3 text-xs font-bold';
const btnGhost = btn + ' border border-white/10 text-zinc-200 hover:bg-white/5';

const vacio = (extra: Partial<Form> = {}): Form => ({
  empleado_id: null,
  reemplaza_id: null,
  nombre: '',
  tipo: 'monto_fijo',
  valor: '',
  moneda: 'USD',
  frecuencia: 'semanal',
  salarial: false,
  vigencia_desde: '',
  vigencia_hasta: '',
  activo: true,
  ...extra,
});

const desdeFila = (b: BeneficioCatalogo): Form => ({
  id: b.id,
  empleado_id: b.empleado_id,
  reemplaza_id: b.reemplaza_id,
  nombre: b.nombre,
  tipo: b.tipo,
  valor: String(b.valor ?? ''),
  moneda: b.moneda,
  frecuencia: b.frecuencia,
  salarial: b.salarial,
  vigencia_desde: b.vigencia_desde ?? '',
  vigencia_hasta: b.vigencia_hasta ?? '',
  activo: b.activo,
});

function valorTexto(b: BeneficioCatalogo): string {
  const v = Number(b.valor) || 0;
  if (b.tipo === 'porcentaje_salario') return v + ' %';
  if (b.tipo === 'dias_adicionales') return v + (v === 1 ? ' día' : ' días');
  return v.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + b.moneda;
}

function vigenciaTexto(b: BeneficioCatalogo): string {
  if (!b.vigencia_desde && !b.vigencia_hasta) return 'Sin límite';
  return (b.vigencia_desde ?? '…') + ' → ' + (b.vigencia_hasta ?? 'sin fin');
}

export default function BeneficiosConfianzaClient() {
  const sp = useSearchParams();
  const [entidades, setEntidades] = useState<Entidad[]>([]);
  const [entidad, setEntidad] = useState(sp.get('entidad_id') ?? '');
  const [beneficios, setBeneficios] = useState<BeneficioCatalogo[]>([]);
  const [trabajadores, setTrabajadores] = useState<Trabajador[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    const r = await fetch('/api/rrhh/beneficios-confianza' + (entidad ? '?entidad_id=' + entidad : ''), { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    setEntidades(j.entidades ?? []);
    setBeneficios(j.beneficios ?? []);
    setTrabajadores(j.trabajadores ?? []);
    setError(j.error ? [j.error, j.hint].filter(Boolean).join(' — ') : null);
  }, [entidad]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const guardar = async () => {
    if (!form) return;
    setGuardando(true);
    setError(null);
    const cuerpo = { ...form, entidad_id: entidad, valor: form.valor.replace(',', '.') };
    const r = await fetch('/api/rrhh/beneficios-confianza', {
      method: form.id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
    });
    const j = await r.json().catch(() => ({}));
    setGuardando(false);
    if (!r.ok) {
      setError([j.error, j.hint].filter(Boolean).join(' — ') || 'No se pudo guardar.');
      return;
    }
    setForm(null);
    setAviso('Beneficio guardado.');
    await cargar();
  };

  const cambiarActivo = async (b: BeneficioCatalogo) => {
    const r = await fetch('/api/rrhh/beneficios-confianza', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: b.id, activo: !b.activo }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setError(j.error ?? 'No se pudo cambiar el estado.');
    }
    await cargar();
  };

  const eliminar = async (b: BeneficioCatalogo) => {
    if (!window.confirm('¿Eliminar el beneficio «' + b.nombre + '»? Si tiene excepciones por trabajador, también se eliminan.')) return;
    const r = await fetch('/api/rrhh/beneficios-confianza?id=' + encodeURIComponent(b.id), { method: 'DELETE' });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setError(j.error ?? 'No se pudo eliminar.');
    }
    await cargar();
  };

  const deEntidad = beneficios.filter((b) => !b.empleado_id);
  const nombreTrab = (id: string | null) => trabajadores.find((t) => t.id === id)?.nombre ?? 'Trabajador';

  const fila = (b: BeneficioCatalogo, extra?: ReactNode) => (
    <div key={b.id} className={'rounded-xl border px-3 py-2 ' + (b.activo ? 'border-white/10 bg-black/20' : 'border-white/5 bg-black/10 opacity-60')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {b.nombre} {!b.activo ? <span className="ml-1 text-xs font-normal text-zinc-500">(desactivado)</span> : null}
          </p>
          <p className="text-xs text-zinc-400">
            {ETIQUETA_TIPO[b.tipo]} · {valorTexto(b)} · {ETIQUETA_FRECUENCIA[b.frecuencia]} · {b.salarial ? 'Salarial' : 'No salarial'} · Vigencia: {vigenciaTexto(b)}
          </p>
          {extra}
        </div>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={btnGhost} onClick={() => setForm(desdeFila(b))}>Editar</button>
          <button type="button" className={btnGhost} onClick={() => void cambiarActivo(b)}>{b.activo ? 'Desactivar' : 'Activar'}</button>
          <button type="button" className={btn + ' text-rose-300 hover:bg-rose-500/10'} onClick={() => void eliminar(b)}>Eliminar</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0a0a0f] pb-28 text-zinc-100">
      <div className="mx-auto max-w-5xl px-4 pt-6">
        <div className="flex flex-wrap gap-3 text-xs font-semibold">
          <Link href="/rrhh" className="text-sky-300">← Recursos Humanos</Link>
          <Link href={'/rrhh/nomina-confianza' + (entidad ? '?entidad_id=' + entidad : '')} className="text-sky-300">Nómina de obreros de confianza</Link>
        </div>
        <h1 className="mt-3 text-2xl font-bold">Beneficios obrero de confianza</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Beneficios adicionales por entidad para los obreros de confianza. Puedes crear excepciones para un trabajador. Se aplican en la nómina de la entidad, en la vista de convención y en la de paquete.
        </p>

        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="min-w-[14rem] text-xs text-zinc-400">Entidad
            <select className={inp} value={entidad} onChange={(e) => { setEntidad(e.target.value); setForm(null); }}>
              <option value="">Elige la entidad…</option>
              {entidades.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          </label>
          {entidad ? (
            <button type="button" className={btn + ' bg-sky-600 text-white'} onClick={() => setForm(vacio())}>+ Nuevo beneficio</button>
          ) : null}
        </div>

        {error ? <p className="mt-3 rounded-xl border border-rose-400/30 bg-rose-950/30 p-3 text-sm text-rose-200">{error}</p> : null}
        {aviso ? <p className="mt-3 text-xs text-emerald-300">{aviso}</p> : null}

        {form ? (
          <div className={card + ' mt-4 space-y-3'}>
            <p className="text-sm font-semibold">
              {form.id ? 'Editar beneficio' : 'Nuevo beneficio'}
              {form.reemplaza_id ? ' · excepción para ' + nombreTrab(form.empleado_id) : form.empleado_id ? ' · solo para ' + nombreTrab(form.empleado_id) : ' · para todos los obreros de confianza de la entidad'}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-zinc-400">Nombre
                <input className={inp} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Ej. Bono de transporte" />
              </label>
              <label className="text-xs text-zinc-400">Tipo
                <select className={inp} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoBeneficio })}>
                  <option value="monto_fijo">Monto fijo</option>
                  <option value="porcentaje_salario">% del salario</option>
                  <option value="dias_adicionales">Días adicionales (vacaciones, utilidades…)</option>
                </select>
              </label>
              <label className="text-xs text-zinc-400">{form.tipo === 'porcentaje_salario' ? 'Porcentaje (%)' : form.tipo === 'dias_adicionales' ? 'Días' : 'Monto'}
                <input className={inp} inputMode="decimal" value={form.valor} onChange={(e) => setForm({ ...form, valor: e.target.value })} />
              </label>
              <label className="text-xs text-zinc-400">Moneda
                <select className={inp} value={form.moneda} disabled={form.tipo !== 'monto_fijo'} onChange={(e) => setForm({ ...form, moneda: e.target.value as Moneda })}>
                  <option value="USD">USD</option>
                  <option value="VES">VES (Bs)</option>
                </select>
              </label>
              <label className="text-xs text-zinc-400">Frecuencia
                <select className={inp} value={form.frecuencia} onChange={(e) => setForm({ ...form, frecuencia: e.target.value as FrecuenciaBeneficio })}>
                  <option value="semanal">Semanal</option>
                  <option value="mensual">Mensual</option>
                  <option value="anual">Anual</option>
                  <option value="unica">Única</option>
                </select>
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-zinc-300">
                <input type="checkbox" checked={form.salarial} onChange={(e) => setForm({ ...form, salarial: e.target.checked })} />
                Salarial (afecta prestaciones y utilidades)
              </label>
              <label className="text-xs text-zinc-400">Vigencia desde{form.frecuencia === 'unica' ? ' *' : ''}
                <input type="date" className={inp} value={form.vigencia_desde} onChange={(e) => setForm({ ...form, vigencia_desde: e.target.value })} />
              </label>
              <label className="text-xs text-zinc-400">Vigencia hasta
                <input type="date" className={inp} value={form.vigencia_hasta} onChange={(e) => setForm({ ...form, vigencia_hasta: e.target.value })} />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm text-zinc-300">
              <input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} /> Activo
            </label>
            {form.reemplaza_id ? (
              <p className="text-xs text-zinc-500">Si desactivas esta excepción, el trabajador no recibe ese beneficio de la entidad.</p>
            ) : null}
            <div className="flex gap-2">
              <button type="button" disabled={guardando} className={btn + ' bg-emerald-600 text-white disabled:opacity-50'} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar'}</button>
              <button type="button" className={btnGhost} onClick={() => setForm(null)}>Cancelar</button>
            </div>
          </div>
        ) : null}

        {entidad ? (
          <>
            <section className="mt-6 space-y-2">
              <h2 className="text-lg font-semibold">Beneficios de la entidad</h2>
              {deEntidad.length === 0 ? <p className="text-sm text-zinc-500">Todavía no hay beneficios. Pulsa «+ Nuevo beneficio».</p> : null}
              {deEntidad.map((b) => fila(b))}
            </section>

            <section className="mt-6 space-y-3">
              <h2 className="text-lg font-semibold">Obreros de confianza y excepciones por trabajador</h2>
              {trabajadores.length === 0 ? <p className="text-sm text-zinc-500">Esta entidad no tiene obreros de confianza en su nómina.</p> : null}
              {trabajadores.map((t) => {
                const propios = beneficios.filter((b) => b.empleado_id === t.id);
                return (
                  <div key={t.id} className={card}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{t.nombre || 'Sin nombre'} <span className="text-xs font-normal text-zinc-400">{t.cedula}</span></p>
                      <button type="button" className={btnGhost} onClick={() => setForm(vacio({ empleado_id: t.id }))}>+ Beneficio solo para este trabajador</button>
                    </div>
                    {deEntidad.length ? (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {deEntidad.map((b) => {
                          const exc = propios.find((x) => x.reemplaza_id === b.id);
                          return exc ? (
                            <span key={b.id} className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-xs text-amber-200">{b.nombre}: excepción</span>
                          ) : (
                            <button
                              key={b.id}
                              type="button"
                              className="rounded-full border border-white/10 px-2 py-0.5 text-xs text-zinc-300 hover:bg-white/5"
                              onClick={() => setForm({ ...desdeFila(b), id: undefined, empleado_id: t.id, reemplaza_id: b.id })}
                            >
                              Crear excepción de «{b.nombre}»
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                    <div className="mt-2 space-y-2">
                      {propios.map((b) =>
                        fila(
                          b,
                          <p className="text-xs text-amber-200/80">
                            {b.reemplaza_id ? 'Excepción de «' + (beneficios.find((x) => x.id === b.reemplaza_id)?.nombre ?? 'beneficio') + '»' : 'Beneficio propio'}
                          </p>,
                        ),
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
