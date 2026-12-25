import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { accesoRrhhObra, resolverSitio, respuestaErrorDb } from '@/lib/rrhh/asistenciaFacial/server';
import { generarToken, pistaToken } from '@/lib/rrhh/asistenciaFacial/tokens';
import { cifrarSecreto } from '@/lib/rrhh/asistenciaFacial/cifradoDispositivo';
import { hostPermitido } from '@/lib/rrhh/asistenciaFacial/hikvisionConexion';


function puertoDe(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return NaN;
  return n;
}

function validarConexion(body: Record<string, unknown>): string | null {
  if (typeof body.host === 'string' && body.host.trim() && !hostPermitido(body.host)) return 'La IP o el host no es válido.';
  const p = puertoDe(body.puerto);
  if (p != null && Number.isNaN(p)) return 'El puerto debe estar entre 1 y 65535.';
  return null;
}

function conexionDesdeBody(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (typeof body.host === 'string') out.host = body.host.trim().slice(0, 253) || null;
  const p = puertoDe(body.puerto);
  if (p != null && !Number.isNaN(p)) out.puerto = p;
  if (typeof body.usar_https === 'boolean') out.usar_https = body.usar_https;
  if (typeof body.usuario === 'string') out.usuario = body.usuario.trim().slice(0, 80) || null;
  if (typeof body.contrasena === 'string' && body.contrasena) {
    const c = cifrarSecreto(body.contrasena);
    if (c) out.clave_cifrada = c;
  }
  return out;
}

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const url = new URL(req.url);
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const s = await resolverSitio((admin.client as any), {
    obraId: url.searchParams.get('obra_id'),
    proyectoId: url.searchParams.get('proyecto_id'),
  });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;
  const { data, error } = await (admin.client as any)
    .from('rrhh_asistencia_dispositivos')
    .select('id,nombre,modelo,numero_serie,activo,modo_tipo,zona_minutos,ultimo_evento_at,ultimo_evento_resumen,created_at,host,puerto,usar_https,usuario,clave_cifrada,ultima_prueba_at,ultima_prueba_ok,ultima_prueba_mensaje')
    .eq('proyecto_id', s.sitio.proyecto_id)
    .order('created_at', { ascending: false });
  let filas = (data ?? []) as Array<Record<string, unknown>>;
  let migracionPendiente = false;
  if (error) {
    const msg = String((error as { message?: string }).message ?? '');
    if (!/host|clave_cifrada|ultima_prueba|column/i.test(msg)) return respuestaErrorDb(error);
    migracionPendiente = true;
    const base = await (admin.client as any)
      .from('rrhh_asistencia_dispositivos')
      .select('id,nombre,modelo,numero_serie,activo,modo_tipo,zona_minutos,ultimo_evento_at,ultimo_evento_resumen,created_at')
      .eq('proyecto_id', s.sitio.proyecto_id)
      .order('created_at', { ascending: false });
    if (base.error) return respuestaErrorDb(base.error);
    filas = (base.data ?? []) as Array<Record<string, unknown>>;
  }
  const dispositivos = filas.map((d) => {
    const { clave_cifrada, ...resto } = d;
    return { ...resto, tiene_clave: Boolean(clave_cifrada) };
  });
  const mapas = await (admin.client as any)
    .from('rrhh_asistencia_hik_mapa')
    .select('id,dispositivo_id,employee_no,empleado_id')
    .in('dispositivo_id', filas.map((d) => String(d.id)).concat(['00000000-0000-0000-0000-000000000000']));
  return NextResponse.json({ sitio: s.sitio, dispositivos, mapa: mapas.data ?? [], migracion_pendiente: migracionPendiente });
}

export async function POST(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const s = await resolverSitio((admin.client as any), {
    obraId: body.obra_id ? String(body.obra_id) : null,
    proyectoId: body.proyecto_id ? String(body.proyecto_id) : null,
  });
  if (!s.sitio) return NextResponse.json({ error: s.error ?? 'Sitio no válido' }, { status: 400 });
  const acc = await accesoRrhhObra(s.sitio.proyecto_id);
  if (!acc.ok) return acc.response;
  const val = validarConexion(body);
  if (val) return NextResponse.json({ error: val }, { status: 400 });
  if (typeof body.contrasena === 'string' && body.contrasena && !cifrarSecreto(body.contrasena)) {
    return NextResponse.json({ error: 'No hay clave de cifrado en el servidor para guardar la contraseña.' }, { status: 503 });
  }
  const secreto = generarToken();
  const { data, error } = await (admin.client as any)
    .from('rrhh_asistencia_dispositivos')
    .insert({
      proyecto_id: s.sitio.proyecto_id,
      obra_id: s.sitio.obra_id,
      nombre: String(body.nombre ?? '').trim() || 'Terminal Hikvision',
      modelo: body.modelo ? String(body.modelo).slice(0, 80) : null,
      numero_serie: body.numero_serie ? String(body.numero_serie).slice(0, 80) : null,
      modo_tipo: body.modo_tipo === 'estado' ? 'estado' : 'auto',
      secreto_hash: createHash('sha256').update(secreto).digest('hex'),
      creado_por: acc.userId ?? null,
      ...conexionDesdeBody(body),
    })
    .select('id,nombre')
    .maybeSingle();
  if (error) return respuestaErrorDb(error);
  const id = (data as { id: string }).id;
  void pistaToken;
  return NextResponse.json({
    dispositivo: data,
    secreto,
    ruta_push: `/api/asistencia/hikvision/${id}?s=${secreto}`,
  });
}

export async function PATCH(req: Request) {
  const sesionPermiso = await requireAlgunPermisoWebO503(['equipo.gestionar', 'procura.solicitar', 'almacen.despacho']);
  if (!sesionPermiso.ok) return sesionPermiso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const db = (admin.client as any);

  if (body.mapa && typeof body.mapa === 'object') {
    const m = body.mapa as { dispositivo_id?: string; employee_no?: string; empleado_id?: string };
    const { data: d } = await db.from('rrhh_asistencia_dispositivos').select('proyecto_id').eq('id', String(m.dispositivo_id ?? '')).maybeSingle();
    if (!d) return NextResponse.json({ error: 'Dispositivo no encontrado' }, { status: 404 });
    const acc = await accesoRrhhObra((d as { proyecto_id: string }).proyecto_id);
    if (!acc.ok) return acc.response;
    if (!m.employee_no || !m.empleado_id) return NextResponse.json({ error: 'Faltan número de empleado o trabajador' }, { status: 400 });
    const { error } = await db
      .from('rrhh_asistencia_hik_mapa')
      .upsert({ dispositivo_id: m.dispositivo_id, employee_no: String(m.employee_no).trim(), empleado_id: m.empleado_id }, { onConflict: 'dispositivo_id,employee_no' });
    if (error) return respuestaErrorDb(error);
    return NextResponse.json({ ok: true });
  }

  const id = String(body.id ?? '');
  const { data: d } = await db.from('rrhh_asistencia_dispositivos').select('proyecto_id').eq('id', id).maybeSingle();
  if (!d) return NextResponse.json({ error: 'Dispositivo no encontrado' }, { status: 404 });
  const acc = await accesoRrhhObra((d as { proyecto_id: string }).proyecto_id);
  if (!acc.ok) return acc.response;
  const cambios: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.activo === 'boolean') cambios.activo = body.activo;
  if (body.modo_tipo === 'auto' || body.modo_tipo === 'estado') cambios.modo_tipo = body.modo_tipo;
  if (typeof body.nombre === 'string' && body.nombre.trim()) cambios.nombre = body.nombre.trim().slice(0, 80);
  if (typeof body.modelo === 'string') cambios.modelo = body.modelo.trim().slice(0, 80) || null;
  const val = validarConexion(body);
  if (val) return NextResponse.json({ error: val }, { status: 400 });
  Object.assign(cambios, conexionDesdeBody(body));
  if (typeof body.contrasena === 'string' && body.contrasena) {
    const cifrada = cifrarSecreto(body.contrasena);
    if (!cifrada) return NextResponse.json({ error: 'No hay clave de cifrado en el servidor para guardar la contraseña.' }, { status: 503 });
    cambios.clave_cifrada = cifrada;
  }
  const { error } = await db.from('rrhh_asistencia_dispositivos').update(cambios).eq('id', id);
  if (error) return respuestaErrorDb(error);
  return NextResponse.json({ ok: true });
}
