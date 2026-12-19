'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { ESTADOS_VENTA } from '@/lib/presupuesto/listaPresupuestos';
import { disciplinaDesdeCodigo } from '@/lib/control-obra/disciplinaPartida';
import { esMigracionPendiente } from '@/lib/control-obra/mapearFilas';
import { partidasDesdeItemsPresupuesto, payloadPartidasObra } from '@/lib/control-obra/partidasDesdePresupuesto';
import { ESTADOS_OBRA_CONTROL, UNIDADES_PARTIDA, type UnidadPartidaObra } from '@/lib/control-obra/tipos';

type ProyectoOpt = { id: string; nombre: string };
type PresupuestoOpt = { id: string; customer_name: string; numero_correlativo?: number | null; items?: unknown };

type PartidaDraft = {
  codigo: string;
  descripcion: string;
  unidad: UnidadPartidaObra;
  cantidad_contratada: string;
  precio_unitario: string;
};

const VACIA: PartidaDraft = {
  codigo: '',
  descripcion: '',
  unidad: 'UND',
  cantidad_contratada: '',
  precio_unitario: '',
};

export default function NuevaObraPanel({
  onCerrar,
  onCreada,
}: {
  onCerrar: () => void;
  onCreada: (obraId: string) => void;
}) {
  const [nombre, setNombre] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [estado, setEstado] = useState<(typeof ESTADOS_OBRA_CONTROL)[number]['id']>('en_ejecucion');
  const [retencion, setRetencion] = useState('10');
  const [anticipo, setAnticipo] = useState('20');
  const [esMuestra, setEsMuestra] = useState(false);
  const [proyectoId, setProyectoId] = useState('');
  const [presupuestoId, setPresupuestoId] = useState('');
  const [proyectos, setProyectos] = useState<ProyectoOpt[]>([]);
  const [presupuestos, setPresupuestos] = useState<PresupuestoOpt[]>([]);
  const [partidas, setPartidas] = useState<PartidaDraft[]>([{ ...VACIA }]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let cancel = false;
    try {
      const supabase = createClient();
      void Promise.all([
        supabase.from('ci_proyectos').select('id,nombre').order('nombre').limit(200),
        supabase
          .from('budgets')
          .select('id, customer_name, numero_correlativo, items, status')
          .in('status', [...ESTADOS_VENTA])
          .order('created_at', { ascending: false })
          .limit(80),
      ]).then(([p, b]) => {
        if (cancel) return;
        setProyectos(((p.data ?? []) as ProyectoOpt[]).filter((x) => x.id && x.nombre));
        setPresupuestos(((b.data ?? []) as PresupuestoOpt[]).filter((x) => x.id));
      });
    } catch {
      /* sin supabase */
    }
    return () => {
      cancel = true;
    };
  }, []);

  function aplicarPresupuesto(id: string) {
    setPresupuestoId(id);
    const b = presupuestos.find((x) => x.id === id);
    if (!b) return;
    if (!nombre.trim()) {
      const nro = b.numero_correlativo ? `P-${b.numero_correlativo}` : '';
      setNombre(`Obra ${b.customer_name}${nro ? ` — ${nro}` : ''}`);
    }
    const mapped = partidasDesdeItemsPresupuesto(b.items);
    if (mapped.length > 0) {
      setPartidas(
        mapped.map((p) => ({
          codigo: p.codigo,
          descripcion: p.descripcion,
          unidad: p.unidad,
          cantidad_contratada: String(p.cantidad_contratada),
          precio_unitario: String(p.precio_unitario),
        })),
      );
    }
  }

  async function crear() {
    const titulo = nombre.trim();
    if (titulo.length < 2) {
      setAviso('Indique el nombre de la obra.');
      return;
    }
    const ret = Number(String(retencion).replace(',', '.')) || 0;
    const ant = Number(String(anticipo).replace(',', '.')) || 0;
    if (ret + ant > 100) {
      setAviso('Retención + anticipo no puede superar 100 %.');
      return;
    }
    setGuardando(true);
    setAviso(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('obras')
        .insert({
          nombre: titulo,
          ubicacion: ubicacion.trim() || null,
          estado,
          porcentaje_retencion: esMuestra ? 0 : ret,
          porcentaje_anticipo: esMuestra ? 0 : ant,
          es_muestra: esMuestra,
          proyecto_id: proyectoId || null,
          presupuesto_id: presupuestoId || null,
        })
        .select('id')
        .single();
      if (error) {
        throw new Error(
          esMigracionPendiente(error.message)
            ? 'Pendiente aplicar la migración 423_control_obra_ejecucion.sql.'
            : error.message,
        );
      }
      const obraId = String((data as { id: string }).id);
      const drafts = partidas
        .map((p, i) => ({
          codigo: p.codigo.trim() || `P${String(i + 1).padStart(2, '0')}`,
          descripcion: p.descripcion.trim(),
          unidad: p.unidad,
          cantidad_contratada: Number(String(p.cantidad_contratada).replace(',', '.')) || 0,
          precio_unitario: Number(String(p.precio_unitario).replace(',', '.')) || 0,
          cantidad_acumulada: 0,
          activa: true,
          disciplina: disciplinaDesdeCodigo(p.codigo),
        }))
        .filter((p) => p.descripcion && p.cantidad_contratada > 0);
      if (drafts.length > 0) {
        const { error: eP } = await supabase.from('partidas_obra').insert(payloadPartidasObra(obraId, drafts));
        if (eP) throw new Error(eP.message);
      }
      onCreada(obraId);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo crear la obra.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" role="dialog">
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-[var(--bg-secondary)] p-4 sm:rounded-2xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Nueva obra</h2>
          <button type="button" onClick={onCerrar} className="text-[13px] text-[var(--ios-blue)]">
            Cerrar
          </button>
        </div>
        <div className="mt-3 space-y-2">
          <input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Nombre de la obra"
            className="h-10 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[14px]"
          />
          <input
            value={ubicacion}
            onChange={(e) => setUbicacion(e.target.value)}
            placeholder="Ubicación (opcional)"
            className="h-10 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[14px]"
          />
          <select
            value={estado}
            onChange={(e) => setEstado(e.target.value as typeof estado)}
            className="h-10 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[14px]"
          >
            {ESTADOS_OBRA_CONTROL.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </select>
          <label className="block text-[11px] text-[var(--label-tertiary)]">
            Vincular a proyecto CRM (opcional)
            <select
              value={proyectoId}
              onChange={(e) => setProyectoId(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[14px] text-[var(--label-primary)]"
            >
              <option value="">Sin proyecto</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[11px] text-[var(--label-tertiary)]">
            Copiar de presupuesto aprobado (opcional)
            <select
              value={presupuestoId}
              onChange={(e) => aplicarPresupuesto(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[14px] text-[var(--label-primary)]"
            >
              <option value="">Sin presupuesto</option>
              {presupuestos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.customer_name}
                  {p.numero_correlativo != null ? ` · P-${p.numero_correlativo}` : ''}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              inputMode="decimal"
              value={retencion}
              onChange={(e) => setRetencion(e.target.value)}
              placeholder="Retención %"
              disabled={esMuestra}
              className="h-10 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[14px] disabled:opacity-50"
            />
            <input
              inputMode="decimal"
              value={anticipo}
              onChange={(e) => setAnticipo(e.target.value)}
              placeholder="Anticipo %"
              disabled={esMuestra}
              className="h-10 rounded-xl border border-[var(--separator)] bg-[var(--bg-tertiary)] px-3 text-[14px] disabled:opacity-50"
            />
          </div>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={esMuestra} onChange={(e) => setEsMuestra(e.target.checked)} />
            Muestra sin costo
          </label>
        </div>

        <h3 className="mt-4 text-[13px] font-semibold">Partidas</h3>
        <div className="mt-2 space-y-2">
          {partidas.map((p, i) => (
            <div key={i} className="rounded-xl border border-[var(--separator)] p-2">
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  value={p.codigo}
                  onChange={(e) => {
                    const next = partidas.slice();
                    next[i] = { ...p, codigo: e.target.value };
                    setPartidas(next);
                  }}
                  placeholder="Código"
                  className="h-8 rounded-lg bg-[var(--bg-tertiary)] px-2 text-[12px]"
                />
                <select
                  value={p.unidad}
                  onChange={(e) => {
                    const next = partidas.slice();
                    next[i] = { ...p, unidad: e.target.value as UnidadPartidaObra };
                    setPartidas(next);
                  }}
                  className="h-8 rounded-lg bg-[var(--bg-tertiary)] px-2 text-[12px]"
                >
                  {UNIDADES_PARTIDA.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </div>
              <input
                value={p.descripcion}
                onChange={(e) => {
                  const next = partidas.slice();
                  next[i] = { ...p, descripcion: e.target.value };
                  setPartidas(next);
                }}
                placeholder="Descripción"
                className="mt-1 h-8 w-full rounded-lg bg-[var(--bg-tertiary)] px-2 text-[12px]"
              />
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <input
                  inputMode="decimal"
                  value={p.cantidad_contratada}
                  onChange={(e) => {
                    const next = partidas.slice();
                    next[i] = { ...p, cantidad_contratada: e.target.value };
                    setPartidas(next);
                  }}
                  placeholder="Cantidad"
                  className="h-8 rounded-lg bg-[var(--bg-tertiary)] px-2 text-[12px]"
                />
                <input
                  inputMode="decimal"
                  value={p.precio_unitario}
                  onChange={(e) => {
                    const next = partidas.slice();
                    next[i] = { ...p, precio_unitario: e.target.value };
                    setPartidas(next);
                  }}
                  placeholder="P.U. USD"
                  className="h-8 rounded-lg bg-[var(--bg-tertiary)] px-2 text-[12px]"
                />
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPartidas((prev) => [...prev, { ...VACIA }])}
          className="mt-2 text-[12px] font-medium text-[var(--ios-blue)]"
        >
          + Añadir partida
        </button>

        {aviso ? <p className="mt-2 text-[12px] text-[var(--ios-red)]">{aviso}</p> : null}
        <button
          type="button"
          disabled={guardando}
          onClick={() => void crear()}
          className="mt-3 h-11 w-full rounded-xl bg-[var(--ios-blue)] text-[14px] font-semibold text-white disabled:opacity-60"
        >
          {guardando ? 'Creando…' : 'Crear obra'}
        </button>
      </div>
    </div>
  );
}
