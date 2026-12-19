'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fechaCivilCaracas } from '@/lib/control-obra/calcularAvance';
import {
  conTimeout,
  esMigracionPendiente,
  mapearFoto,
  mapearMedicion,
  mapearObra,
  mapearParte,
  mapearPartida,
  mensajeErrorControlObra,
} from '@/lib/control-obra/mapearFilas';
import type { FotoMedicion, MedicionControl, ObraControl, ParteDiario, PartidaControl } from '@/lib/control-obra/tipos';
import { friendlyStorageError } from '@/lib/supabase/friendlyStorageError';

const FOTOS_BUCKET = 'fotos-medicion';

export type ControlObraLiveError = {
  mensaje: string;
  migracionPendiente: boolean;
};

export type UseControlObraLiveResult = {
  loading: boolean;
  error: ControlObraLiveError | null;
  obra: ObraControl | null;
  partidas: PartidaControl[];
  mediciones: MedicionControl[];
  fotos: FotoMedicion[];
  parteHoy: ParteDiario | null;
  supabase: ReturnType<typeof createClient> | null;
  refresh: () => Promise<void>;
  guardarParte: (input: Omit<ParteDiario, 'id'> & { id?: string }) => Promise<void>;
  subirFoto: (args: { medicionId: string; file: File; comentario?: string }) => Promise<void>;
  guardarPartida: (input: {
    id?: string;
    codigo: string;
    descripcion: string;
    unidad: PartidaControl['unidad'];
    cantidad_contratada: number;
    precio_unitario: number;
    disciplina?: string;
    activa?: boolean;
  }) => Promise<void>;
  aprobarMuestra: () => Promise<void>;
};

export function useControlObraLive(obraId: string | undefined): UseControlObraLiveResult {
  const supabase = useMemo(() => {
    try {
      return createClient();
    } catch {
      return null;
    }
  }, []);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ControlObraLiveError | null>(null);
  const [obra, setObra] = useState<ObraControl | null>(null);
  const [partidas, setPartidas] = useState<PartidaControl[]>([]);
  const [mediciones, setMediciones] = useState<MedicionControl[]>([]);
  const [fotos, setFotos] = useState<FotoMedicion[]>([]);
  const [parteHoy, setParteHoy] = useState<ParteDiario | null>(null);

  const refresh = useCallback(async () => {
    if (!supabase || !obraId) {
      setLoading(false);
      setError(
        !obraId
          ? null
          : { mensaje: 'Falta configuración de Supabase.', migracionPendiente: false },
      );
      return;
    }
    setLoading(true);
    try {
    const { data: obraRow, error: eObra } = await conTimeout(
      supabase.from('obras').select('*').eq('id', obraId).maybeSingle(),
    );
    if (eObra) {
      setError({
        mensaje: mensajeErrorControlObra(eObra.message),
        migracionPendiente: esMigracionPendiente(eObra.message),
      });
      return;
    }
    const mapped = mapearObra(obraRow as Record<string, unknown> | null);
    if (!mapped) {
      setError({ mensaje: 'No se encontró esa obra.', migracionPendiente: false });
      setObra(null);
      setLoading(false);
      return;
    }
    setObra(mapped);
    setError(null);

    const hoy = fechaCivilCaracas();
    const [resumenRes, medRes, parteRes] = await Promise.all([
      supabase.from('v_partidas_resumen').select('*').eq('obra_id', obraId).order('codigo'),
      supabase
        .from('mediciones_diarias')
        .select('*')
        .eq('obra_id', obraId)
        .order('fecha', { ascending: false })
        .limit(200),
      supabase.from('partes_diarios').select('*').eq('obra_id', obraId).eq('fecha', hoy).maybeSingle(),
    ]);

    const partidasMapped = ((resumenRes.data ?? []) as Record<string, unknown>[]).map(mapearPartida);
    setPartidas(partidasMapped);
    const precioPorPartida = new Map(partidasMapped.map((p) => [p.id, p.precio_unitario]));
    const medicionesMapped = ((medRes.data ?? []) as Record<string, unknown>[]).map((row) =>
      mapearMedicion(row, precioPorPartida),
    );
    setMediciones(medicionesMapped);
    setParteHoy(mapearParte(parteRes.data as Record<string, unknown> | null));

    const ids = medicionesMapped.map((m) => m.id).filter((id): id is string => Boolean(id));
    if (ids.length > 0) {
      const { data: fotoRows } = await supabase.from('fotos_medicion').select('*').in('medicion_id', ids);
      const mappedFotos = ((fotoRows ?? []) as Record<string, unknown>[]).map(mapearFoto);
      const withUrls = await Promise.all(
        mappedFotos.map(async (f) => {
          const { data } = await supabase.storage.from(FOTOS_BUCKET).createSignedUrl(f.storage_path, 3600);
          return { ...f, url: data?.signedUrl ?? null };
        }),
      );
      setFotos(withUrls);
    } else {
      setFotos([]);
    }
    } catch (e) {
      setError({
        mensaje: mensajeErrorControlObra(e instanceof Error ? e.message : undefined),
        migracionPendiente: false,
      });
    } finally {
      setLoading(false);
    }
  }, [obraId, supabase]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const guardarParte = useCallback(
    async (input: Omit<ParteDiario, 'id'> & { id?: string }) => {
      if (!supabase) throw new Error('Sin Supabase');
      const payload = {
        obra_id: input.obra_id,
        fecha: input.fecha,
        resumen_tecnico: input.resumen_tecnico,
        incidencias: input.incidencias,
        estado: input.estado,
      };
      const { error: err } = await supabase.from('partes_diarios').upsert(payload, { onConflict: 'obra_id,fecha' });
      if (err) throw new Error(err.message);
      await refresh();
    },
    [refresh, supabase],
  );

  const subirFoto = useCallback(
    async ({ medicionId, file, comentario }: { medicionId: string; file: File; comentario?: string }) => {
      if (!supabase || !obraId) throw new Error('Sin Supabase');
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `${obraId}/${medicionId}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from(FOTOS_BUCKET).upload(path, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: file.type || 'image/jpeg',
      });
      if (upErr) throw new Error(friendlyStorageError(FOTOS_BUCKET, upErr.message));
      const { error: insErr } = await supabase.from('fotos_medicion').insert({
        medicion_id: medicionId,
        storage_path: path,
        comentario: comentario?.trim() ?? '',
      });
      if (insErr) throw new Error(insErr.message);
      await refresh();
    },
    [obraId, refresh, supabase],
  );

  const guardarPartida = useCallback(
    async (input: {
      id?: string;
      codigo: string;
      descripcion: string;
      unidad: PartidaControl['unidad'];
      cantidad_contratada: number;
      precio_unitario: number;
      disciplina?: string;
      activa?: boolean;
    }) => {
      if (!supabase || !obraId) throw new Error('Sin Supabase');
      const payload = {
        obra_id: obraId,
        codigo: input.codigo.trim(),
        descripcion: input.descripcion.trim(),
        unidad: input.unidad,
        cantidad_contratada: input.cantidad_contratada,
        precio_unitario: input.precio_unitario,
        disciplina: input.disciplina?.trim() ?? '',
        activa: input.activa !== false,
      };
      if (input.id) {
        const { error: err } = await supabase.from('partidas_obra').update(payload).eq('id', input.id);
        if (err) throw new Error(err.message);
      } else {
        const { error: err } = await supabase.from('partidas_obra').insert(payload);
        if (err) throw new Error(err.message);
      }
      await refresh();
    },
    [obraId, refresh, supabase],
  );

  const aprobarMuestra = useCallback(async () => {
    if (!supabase || !obraId) throw new Error('Sin Supabase');
    const { error: err } = await supabase.from('obras').update({ es_muestra: false }).eq('id', obraId);
    if (err) throw new Error(err.message);
    await refresh();
  }, [obraId, refresh, supabase]);

  return {
    loading,
    error,
    obra,
    partidas,
    mediciones,
    fotos,
    parteHoy,
    supabase,
    refresh,
    guardarParte,
    subirFoto,
    guardarPartida,
    aprobarMuestra,
  };
}
