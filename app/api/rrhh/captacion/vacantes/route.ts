import { randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { baseUrlPublica } from '@/lib/rrhh/solicitudPersonalServer';
import { ordenarEntidadesDimaquinasPrimero } from '@/lib/rrhh/captacion/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

type Need = {
  id: string;
  title: string | null;
  cargo_codigo: string | null;
  cargo_nombre: string | null;
  cargo_nivel: number | null;
  cantidad_requerida: number | null;
  protocol_active: boolean | null;
  captacion_token: string | null;
  examen_primero: boolean | null;
  proyecto_modulo_id: string | null;
  created_at: string;
};

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const q = new URL(req.url).searchParams;
  const entidadId = (q.get('entidad_id') ?? '').trim();
  const proyectoId = (q.get('proyecto_id') ?? q.get('proyecto_modulo') ?? '').trim();
  const base = baseUrlPublica(req);

  let needsQuery = db
    .from('recruitment_needs')
    .select(
      'id,title,cargo_codigo,cargo_nombre,cargo_nivel,cantidad_requerida,protocol_active,captacion_token,examen_primero,proyecto_modulo_id,created_at',
    )
    .order('created_at', { ascending: false })
    .limit(200);
  if (proyectoId) needsQuery = needsQuery.eq('proyecto_modulo_id', proyectoId);

  const { data: needs, error } = await needsQuery;
  if (error) {
    return NextResponse.json(
      {
        error: error.message,
        hint: error.message.includes('captacion_token')
          ? 'Falta la columna captacion_token (migración 073).'
          : undefined,
      },
      { status: 500 },
    );
  }

  let filas = (needs ?? []) as Need[];
  const proyectoIds = Array.from(
    new Set(filas.map((n) => n.proyecto_modulo_id).filter((id): id is string => Boolean(id))),
  );
  const proyectos = new Map<string, { id: string; nombre: string | null; entidad_id: string | null }>();
  if (proyectoIds.length) {
    const { data: pr } = await db.from('ci_proyectos').select('id,nombre,entidad_id').in('id', proyectoIds);
    for (const r of (pr ?? []) as Array<{ id: string; nombre: string | null; entidad_id: string | null }>) {
      proyectos.set(r.id, r);
    }
  }

  if (entidadId) {
    filas = filas.filter((n) => {
      const p = n.proyecto_modulo_id ? proyectos.get(n.proyecto_modulo_id) : null;
      return p?.entidad_id === entidadId;
    });
  }

  const vacantes = [];
  for (const n of filas) {
    let token = (n.captacion_token ?? '').trim();
    if (!token) {
      token = randomBytes(32).toString('hex');
      const { error: up } = await db.from('recruitment_needs').update({ captacion_token: token } as never).eq('id', n.id);
      if (up) token = '';
    }
    const obra = n.proyecto_modulo_id ? proyectos.get(n.proyecto_modulo_id) : null;
    const url = token && base ? `${base}/registro/${encodeURIComponent(token)}` : null;
    const oficio = [n.cargo_codigo, n.cargo_nombre].filter(Boolean).join(' ') || n.title || 'Vacante';
    const waTexto = url
      ? `Postúlate a ${oficio} en ${obra?.nombre ?? 'la obra'}. Completa tu hoja de vida aquí: ${url}`
      : '';
    vacantes.push({
      id: n.id,
      oficio,
      cargo_codigo: n.cargo_codigo,
      plazas: n.cantidad_requerida ?? 1,
      abierta: n.protocol_active !== false,
      examen_primero: Boolean(n.examen_primero),
      proyecto_id: n.proyecto_modulo_id,
      obra_nombre: obra?.nombre ?? null,
      entidad_id: obra?.entidad_id ?? null,
      url,
      wa_me: waTexto ? `https://api.whatsapp.com/send?text=${encodeURIComponent(waTexto)}` : null,
    });
  }

  const { data: ents } = await db.from('ci_entidades').select('id,nombre').limit(200);
  const entidades = ordenarEntidadesDimaquinasPrimero(
    ((ents ?? []) as Array<{ id: string; nombre: string | null }>).map((e) => ({ id: e.id, nombre: e.nombre })),
  );

  return NextResponse.json({ vacantes, entidades });
}
