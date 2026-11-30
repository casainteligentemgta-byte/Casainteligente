'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  moduloProyectosPageShell,
  moduloProyectosStickyHeader,
} from '@/lib/ui/moduloProyectosTheme';
import { EntidadConNombre, SELECT_NOMBRE_ENTIDAD, conNombreEntidad, conNombreFila, nombreEntidad } from '@/lib/entidades/nombreEntidad';
import {
  esContratoCerrado,
  parseModalidadContrato,
  type ModalidadContrato,
} from '@/lib/proyectos/modalidadContrato';

type ObraRow = {
  id: string;
  nombre: string;
  ubicacion: string | null;
  cliente: string | null;
  estado: string;
  precio_venta_usd: number | null;
  fecha_inicio: string | null;
  fecha_entrega_prometida: string;
  notas: string | null;
  entidad_id?: string | null;
};

type EntidadOpt = { id: string; nombre: string; rif: string | null };

export default function EditarObraTalentoPage({ params }: { params: { proyectoId: string } }) {
  const id = String(params?.proyectoId ?? '').trim();
  const supabase = useMemo(() => createClient(), []);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [obra, setObra] = useState<ObraRow | null>(null);

  const [nombre, setNombre] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [cliente, setCliente] = useState('');
  const [estado, setEstado] = useState('activa');
  const [precioUsd, setPrecioUsd] = useState('');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaEntrega, setFechaEntrega] = useState('');
  const [notas, setNotas] = useState('');
  const [entidades, setEntidades] = useState<EntidadOpt[]>([]);
  const [entidadId, setEntidadId] = useState('');
  const [modalidad, setModalidad] = useState<ModalidadContrato>('administracion_delegada');

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('ci_entidades').select(`${SELECT_NOMBRE_ENTIDAD}, rif`);
      setEntidades(conNombreEntidad((data ?? []) as EntidadConNombre[]) as EntidadOpt[]);
    })();
  }, [supabase]);

  const load = useCallback(async () => {
    if (!id) {
      setLoading(false);
      setError('ID inválido.');
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.from('ci_proyectos').select('*').eq('id', id).maybeSingle();
    setLoading(false);
    if (err) {
      setObra(null);
      setError(err.message);
      return;
    }
    if (!data) {
      setObra(null);
      setError('Obra no encontrada.');
      return;
    }
    const raw = data as {
      tipo_proyecto?: string;
      nombre: string;
      obra_ubicacion: string | null;
      obra_cliente: string | null;
      obra_estado_legacy: string | null;
      obra_precio_venta_usd: number | null;
      obra_fecha_inicio: string | null;
      obra_fecha_entrega: string | null;
      obra_notas: string | null;
      entidad_id?: string | null;
      modalidad_contrato?: string | null;
    };
    if (raw.tipo_proyecto && raw.tipo_proyecto !== 'talento') {
      setObra(null);
      setError('Este registro es del módulo integral; edítalo desde el flujo de proyectos integral.');
      return;
    }
    const r: ObraRow = {
      id,
      nombre: raw.nombre,
      ubicacion: raw.obra_ubicacion,
      cliente: raw.obra_cliente,
      estado: raw.obra_estado_legacy === 'cerrada' ? 'cerrada' : 'activa',
      precio_venta_usd: raw.obra_precio_venta_usd,
      fecha_inicio: raw.obra_fecha_inicio,
      fecha_entrega_prometida: raw.obra_fecha_entrega ?? '',
      notas: raw.obra_notas,
      entidad_id: raw.entidad_id,
    };
    setObra(r);
    setNombre(r.nombre ?? '');
    setUbicacion((r.ubicacion ?? '').trim());
    setCliente((r.cliente ?? '').trim());
    setEstado(r.estado === 'cerrada' ? 'cerrada' : 'activa');
    setPrecioUsd(r.precio_venta_usd != null ? String(r.precio_venta_usd) : '');
    setFechaInicio(r.fecha_inicio ? String(r.fecha_inicio).slice(0, 10) : '');
    setFechaEntrega(
      r.fecha_entrega_prometida ? String(r.fecha_entrega_prometida).slice(0, 10) : '',
    );
    setNotas((r.notas ?? '').trim());
    setEntidadId(r.entidad_id ? String(r.entidad_id) : '');
    setModalidad(parseModalidadContrato(raw.modalidad_contrato));
  }, [supabase, id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const n = nombre.trim();
    if (!n || !fechaEntrega) {
      setError('Nombre y fecha de entrega son obligatorios.');
      return;
    }
    if (!entidadId.trim()) {
      setError('Selecciona el patrono / empresa ejecutora.');
      return;
    }
    setSaving(true);
    setError(null);
    setOk(false);
    const precio = precioUsd.trim() === '' ? null : Number(precioUsd.replace(',', '.'));
    if (precio != null && (!Number.isFinite(precio) || precio < 0)) {
      setSaving(false);
      setError(
        esContratoCerrado(modalidad)
          ? 'Monto del contrato (USD) no válido.'
          : 'Precio de venta (USD) no válido.',
      );
      return;
    }
    const ubi = ubicacion.trim();
    const ubicTxt = (ubi || n).trim();
    const notasVal = notas.trim() || null;
    const estadoModulo = estado === 'cerrada' ? 'cerrado' : 'ejecucion';
    const { error: err } = await supabase
      .from('ci_proyectos')
      .update({
        nombre: n,
        estado: estadoModulo,
        ubicacion_texto: ubicTxt,
        observaciones: notasVal,
        obra_ubicacion: ubi || null,
        obra_cliente: cliente.trim() || null,
        obra_estado_legacy: estado,
        obra_precio_venta_usd: precio,
        monto_aproximado: precio != null && Number.isFinite(precio) ? precio : 0,
        obra_fecha_inicio: fechaInicio.trim() || null,
        obra_fecha_entrega: fechaEntrega,
        obra_notas: notasVal,
        entidad_id: entidadId.trim(),
        modalidad_contrato: modalidad,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .eq('tipo_proyecto', 'talento');
    setSaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    setOk(true);
  }

  const fieldClass =
    'mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-sky-500/40';
  const labelClass = 'block text-[10px] font-semibold uppercase tracking-wide text-zinc-500';

  return (
    <div style={moduloProyectosPageShell}>
      <div style={moduloProyectosStickyHeader}>
        <div>
          <Link
            href="/proyectos/modulo"
            style={{ color: 'rgba(90,200,250,0.95)', fontSize: '13px', fontWeight: 600, textDecoration: 'none' }}
          >
            ← Proyectos
          </Link>
          <h1 style={{ color: 'white', fontSize: '22px', fontWeight: 800, margin: '8px 0 0' }}>Modificar obra</h1>
          <p style={{ color: 'rgba(255,255,255,0.45)', fontSize: '12px', margin: '4px 0 0' }}>
            Talento · <code className="text-zinc-400">ci_proyectos</code> (tipo talento)
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-2xl px-4 pb-10 pt-2">
        {loading ? <p className="text-sm text-zinc-500">Cargando obra…</p> : null}
        {error ? <p className="text-sm text-red-400">{error}</p> : null}
        {ok ? (
          <p className="mb-4 text-sm text-emerald-400">
            Cambios guardados.{' '}
            <Link href={`/proyectos/${id}/finanzas`} className="font-semibold text-sky-400 underline">
              Ver finanzas
            </Link>{' '}
            o{' '}
            <Link href="/proyectos/modulo" className="font-semibold text-sky-400 underline">
              Volver al listado
            </Link>
            .
          </p>
        ) : null}

        {!loading && obra ? (
          <form
            onSubmit={(e) => void onSubmit(e)}
            className="space-y-4 rounded-2xl border border-white/10 bg-zinc-900/70 p-6 shadow-lg backdrop-blur-xl"
          >
            <div>
              <label className={labelClass}>Nombre *</label>
              <input required value={nombre} onChange={(e) => setNombre(e.target.value)} className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>Ubicación</label>
              <input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>Patrono / empresa ejecutora *</label>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                <Link href="/configuracion/entidades" className="font-semibold text-sky-400 underline hover:text-sky-300">
                  Gestionar entidades
                </Link>
              </p>
              <select
                required
                value={entidadId}
                onChange={(e) => setEntidadId(e.target.value)}
                className={fieldClass}
                style={{ colorScheme: 'dark' }}
              >
                <option value="">— Selecciona patrono —</option>
                {entidades.map((en) => (
                  <option key={en.id} value={en.id} className="bg-zinc-900">
                    {en.nombre}
                    {en.rif ? ` · ${en.rif}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Cliente (texto)</label>
              <input value={cliente} onChange={(e) => setCliente(e.target.value)} className={fieldClass} />
            </div>
            <div>
              <label className={labelClass}>Estado</label>
              <select
                value={estado}
                onChange={(e) => setEstado(e.target.value)}
                className={fieldClass}
                style={{ colorScheme: 'dark' }}
              >
                <option value="activa" className="bg-zinc-900">
                  activa
                </option>
                <option value="cerrada" className="bg-zinc-900">
                  cerrada
                </option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Modalidad</label>
              <select
                value={modalidad}
                onChange={(e) => setModalidad(parseModalidadContrato(e.target.value))}
                className={fieldClass}
                style={{ colorScheme: 'dark' }}
              >
                <option value="administracion_delegada" className="bg-zinc-900">
                  Administración delegada
                </option>
                <option value="contrato_cerrado" className="bg-zinc-900">
                  Contrato cerrado
                </option>
              </select>
            </div>
            <div>
              <label className={labelClass}>
                {esContratoCerrado(modalidad) ? 'Monto del contrato (USD)' : 'Precio venta (USD)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={precioUsd}
                onChange={(e) => setPrecioUsd(e.target.value)}
                className={fieldClass}
                placeholder="Opcional"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Fecha inicio</label>
                <input
                  type="date"
                  value={fechaInicio}
                  onChange={(e) => setFechaInicio(e.target.value)}
                  className={fieldClass}
                  style={{ colorScheme: 'dark' }}
                />
              </div>
              <div>
                <label className={labelClass}>Fecha entrega *</label>
                <input
                  required
                  type="date"
                  value={fechaEntrega}
                  onChange={(e) => setFechaEntrega(e.target.value)}
                  className={fieldClass}
                  style={{ colorScheme: 'dark' }}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Notas</label>
              <textarea
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                rows={3}
                className={fieldClass}
                placeholder="Opcional"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#007AFF] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0062CC] disabled:opacity-50"
            >
              {saving ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
