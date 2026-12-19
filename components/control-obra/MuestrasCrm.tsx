'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { disciplinaDesdeCodigo } from '@/lib/control-obra/disciplinaPartida';
import { descargarValuacionExcel, descargarValuacionPdf } from '@/lib/control-obra/descargarValuacion';
import {
  conTimeout,
  esMigracionPendiente,
  mapearObra,
  mapearPartida,
  mapearSolicitud,
  mensajeErrorControlObra,
} from '@/lib/control-obra/mapearFilas';
import { payloadPartidasObra } from '@/lib/control-obra/partidasDesdePresupuesto';
import type { ObraControl, PartidaControl, SolicitudMuestra } from '@/lib/control-obra/tipos';
import { MOCK_OBRA_MUESTRA, MOCK_PARTIDAS } from '@/lib/control-obra/mockObra';

const BUCKET = 'muestra-control-obra';

export default function MuestrasCrm() {
  const [solicitudes, setSolicitudes] = useState<SolicitudMuestra[]>([]);
  const [muestras, setMuestras] = useState<(ObraControl & { partidas: PartidaControl[] })[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data: sols, error: e1 } = await conTimeout(
        supabase
          .from('control_obra_muestra_solicitudes')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100),
      );
      if (e1) {
        setError(
          esMigracionPendiente(e1.message)
            ? 'Pendiente aplicar 424_control_obra_muestra.sql en el SQL Editor.'
            : mensajeErrorControlObra(e1.message),
        );
        return;
      }
      setSolicitudes(((sols ?? []) as Record<string, unknown>[]).map(mapearSolicitud));
      const { data: obras } = await supabase.from('obras').select('*').eq('es_muestra', true).order('created_at', {
        ascending: false,
      });
      const mapped = ((obras ?? []) as Record<string, unknown>[]).map(mapearObra).filter((o): o is ObraControl => Boolean(o));
      const ids = mapped.map((o) => o.id);
      let partidas: PartidaControl[] = [];
      if (ids.length > 0) {
        const { data: pr } = await supabase.from('v_partidas_resumen').select('*').in('obra_id', ids);
        partidas = ((pr ?? []) as Record<string, unknown>[]).map(mapearPartida);
      }
      setMuestras(
        mapped.map((o) => ({
          ...o,
          partidas: partidas.filter((p) => p.obra_id === o.id),
        })),
      );
      setError(null);
    } catch (e) {
      setError(mensajeErrorControlObra(e instanceof Error ? e.message : undefined));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function convertir(s: SolicitudMuestra) {
    setAviso(null);
    try {
      const supabase = createClient();
      const { data, error: e1 } = await supabase
        .from('obras')
        .insert({
          nombre: s.nombre_proyecto,
          ubicacion: s.ubicacion || null,
          cliente_nombre: s.nombre_contacto,
          estado: 'planificacion',
          porcentaje_retencion: 0,
          porcentaje_anticipo: 0,
          es_muestra: true,
        })
        .select('id, token_publico')
        .single();
      if (e1) throw new Error(e1.message);
      const obraId = String((data as { id: string }).id);
      if (s.partidas.length > 0) {
        const drafts = s.partidas.map((p) => ({
          codigo: p.codigo || 'P01',
          descripcion: p.descripcion,
          unidad: p.unidad,
          cantidad_contratada: p.cantidad_contratada,
          precio_unitario: p.precio_unitario,
          cantidad_acumulada: 0,
          activa: true,
          disciplina: disciplinaDesdeCodigo(p.codigo),
        }));
        const { error: e2 } = await supabase.from('partidas_obra').insert(payloadPartidasObra(obraId, drafts));
        if (e2) throw new Error(e2.message);
      }
      const { error: e3 } = await supabase
        .from('control_obra_muestra_solicitudes')
        .update({ estado: 'convertida', obra_id: obraId })
        .eq('id', s.id);
      if (e3) throw new Error(e3.message);
      setAviso('Solicitud convertida en muestra.');
      await cargar();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo convertir.');
    }
  }

  async function copiarEnlace(token: string) {
    const url = `${window.location.origin}/control-obra/publico/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setAviso('Enlace copiado.');
    } catch {
      setAviso(url);
    }
  }

  async function urlFoto(path: string): Promise<string | null> {
    try {
      const supabase = createClient();
      const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
      return data?.signedUrl ?? null;
    } catch {
      return null;
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-6 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[var(--label-tertiary)]">
            Lead magnet
          </p>
          <h1 className="text-xl font-bold">Muestras sin costo</h1>
        </div>
        <div className="flex gap-2">
          <Link href="/control-obra" className="h-10 rounded-xl border border-[var(--separator)] px-3 text-[13px] leading-10">
            Obras
          </Link>
          <Link href="/muestra-control-obra" className="h-10 rounded-xl border border-[var(--separator)] px-3 text-[13px] leading-10">
            Formulario público
          </Link>
        </div>
      </header>

      {error ? <p className="mt-4 text-[13px] text-[var(--ios-orange)]">{error}</p> : null}
      {aviso ? <p className="mt-3 text-[13px] text-[var(--ios-teal)]">{aviso}</p> : null}
      {loading ? <p className="mt-6 text-[13px] text-[var(--label-tertiary)]">Cargando…</p> : null}

      <section className="mt-5">
        <h2 className="text-sm font-semibold">Solicitudes</h2>
        <ul className="mt-2 space-y-2">
          {solicitudes.length === 0 && !loading ? (
            <li className="text-[13px] text-[var(--label-secondary)]">No hay solicitudes todavía.</li>
          ) : null}
          {solicitudes.map((s) => (
            <li
              key={s.id}
              className="rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] p-3"
            >
              <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.nombre_proyecto}</p>
                  <p className="text-[12px] text-[var(--label-secondary)]">
                    {s.nombre_contacto} · {s.telefono || s.email || 'sin contacto'}
                  </p>
                  <p className="text-[11px] text-[var(--label-tertiary)]">
                    {s.estado} · {s.partidas.length} partidas
                    {s.foto_storage_path ? ' · con foto' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {s.foto_storage_path ? (
                    <button
                      type="button"
                      className="text-[12px] text-[var(--ios-blue)]"
                      onClick={() => {
                        void urlFoto(s.foto_storage_path!).then((u) => {
                          if (u) window.open(u, '_blank', 'noopener');
                          else setAviso('No se pudo abrir la foto (migración 424).');
                        });
                      }}
                    >
                      Ver foto
                    </button>
                  ) : null}
                  {s.estado === 'pendiente' ? (
                    <button
                      type="button"
                      onClick={() => void convertir(s)}
                      className="rounded-lg bg-[var(--ios-blue)] px-3 py-1.5 text-[12px] font-semibold text-white"
                    >
                      Convertir a muestra
                    </button>
                  ) : s.obra_id ? (
                    <Link href={`/control-obra/${s.obra_id}`} className="text-[12px] text-[var(--ios-blue)]">
                      Abrir obra
                    </Link>
                  ) : null}
                </div>
              </div>
              {s.partidas.length > 0 ? (
                <ul className="mt-2 text-[11px] text-[var(--label-secondary)]">
                  {s.partidas.slice(0, 4).map((p, i) => (
                    <li key={`${p.codigo}-${i}`}>
                      {p.codigo || '—'} · {p.descripcion} · {p.cantidad_contratada} {p.unidad}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold">Muestras activas</h2>
        <ul className="mt-2 space-y-2">
          {muestras.map((o) => (
            <li
              key={o.id}
              className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--glass-border)] bg-[var(--bg-secondary)] px-3 py-3"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold">{o.nombre}</p>
                <p className="text-[11px] text-[var(--label-tertiary)]">{o.partidas.length} partidas</p>
              </div>
              <div className="flex flex-wrap gap-2 text-[12px]">
                <Link href={`/control-obra/${o.id}`} className="text-[var(--ios-blue)]">
                  Abrir
                </Link>
                <button type="button" onClick={() => void copiarEnlace(o.token_publico)}>
                  Copiar enlace
                </button>
                <button
                  type="button"
                  onClick={() => void descargarValuacionExcel({ obra: o, partidas: o.partidas, mediciones: [] })}
                >
                  Excel
                </button>
                <button
                  type="button"
                  onClick={() => void descargarValuacionPdf({ obra: o, partidas: o.partidas, mediciones: [] })}
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void createClient()
                      .from('obras')
                      .update({ es_muestra: false })
                      .eq('id', o.id)
                      .then(({ error: e }) => {
                        if (e) setAviso(e.message);
                        else {
                          setAviso('Convertida a obra real.');
                          void cargar();
                        }
                      });
                  }}
                  className="font-semibold text-[var(--ios-green)]"
                >
                  Aprobar y convertir a obra real
                </button>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[11px] text-[var(--label-tertiary)]">
          Demo de muestra: {MOCK_OBRA_MUESTRA.nombre} · {MOCK_PARTIDAS.filter((p) => p.activa).length} partidas de
          ejemplo en /control-obra/demo.
        </p>
      </section>
    </main>
  );
}
