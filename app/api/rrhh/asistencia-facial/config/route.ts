import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { accesoRrhhObra, cargarConfigObra, resolverSitio, respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';
import { cargarFeriadosLaborales } from '@/lib/rrhh/feriadosLaborales';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const url = new URL(req.url);
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const s = await resolverSitio((admin.client as any), { proyectoId: url.searchParams.get('proyecto_id'), obraId: url.searchParams.get('obra_id') });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;
  const fer = await cargarFeriadosLaborales(admin.client, { proyectoId: s.sitio.proyecto_id });
  return NextResponse.json({
    config: await cargarConfigObra((admin.client as any), s.sitio.proyecto_id),
    feriados: { fuente: fer.fuente, entidad_id: fer.entidad_id },
  });
}

export async function PUT(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = await resolverSitio((admin.client as any), {
    proyectoId: b.proyecto_id ? String(b.proyecto_id) : null,
    obraId: b.obra_id ? String(b.obra_id) : null,
  });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;
  const n = (v: unknown) => (v == null || v === '' ? null : Number(v));
  // Si no se envía, se conserva lo guardado (por defecto sí).
  const previa = await cargarConfigObra((admin.client as any), s.sitio.proyecto_id);
  const guardada = await (admin.client as any)
    .from('rrhh_asistencia_config')
    .select('horas_jornada')
    .eq('proyecto_id', s.sitio.proyecto_id)
    .maybeSingle();
  // Los campos que no se envían conservan lo guardado (así la pantalla de feriados puede cambiar solo el interruptor).
  const { error } = await (admin.client as any).from('rrhh_asistencia_config').upsert({
    proyecto_id: s.sitio.proyecto_id,
    horas_jornada: 'horas_jornada' in b ? n(b.horas_jornada) : ((guardada.data as { horas_jornada?: number | null } | null)?.horas_jornada ?? null),
    minutos_descanso: b.minutos_descanso == null ? previa.minutosDescanso : (n(b.minutos_descanso) ?? 0),
    redondeo_extra_min: b.redondeo_extra_min == null ? previa.redondeoExtraMin : (n(b.redondeo_extra_min) ?? 0),
    tolerancia_extra_min: b.tolerancia_extra_min == null ? previa.toleranciaExtraMin : (n(b.tolerancia_extra_min) ?? 0),
    umbral_similitud: b.umbral_similitud == null ? previa.umbralSimilitud : (n(b.umbral_similitud) ?? 0.55),
    margen_similitud: b.margen_similitud == null ? previa.margenSimilitud : (n(b.margen_similitud) ?? 0.05),
    exigir_vivacidad: b.exigir_vivacidad == null ? previa.exigirVivacidad : Boolean(b.exigir_vivacidad),
    // Por defecto sí: horas sobre la jornada en sábado/domingo/feriado también como extra.
    extra_en_descanso_feriado:
      b.extra_en_descanso_feriado == null ? previa.extraEnDescansoFeriado : Boolean(b.extra_en_descanso_feriado),
    updated_at: new Date().toISOString(),
  });
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ ok: true, config: await cargarConfigObra((admin.client as any), s.sitio.proyecto_id) });
}
