import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { digitosCedula, validarRegistro, type EntradaRegistro } from '@/lib/rrhh/registroTrabajadores';
import {
  cargarCatalogosRegistro,
  crearTrabajadorRegistrado,
  indiceCedulasExistentes,
} from '@/lib/rrhh/registroTrabajadoresServer';

export const dynamic = 'force-dynamic';

const MAX_FILAS = 500;

type FilaResultado = {
  fila: number;
  nombre: string;
  cedula: string;
  tipo: string;
  cargo: string;
  entidad: string;
  obra: string;
  estado: 'ok' | 'error' | 'creado';
  errores: string[];
  avisos: string[];
  empleado_id?: string;
};

/**
 * POST { filas: EntradaRegistro[], guardar?: boolean }
 * guardar=false (por defecto): vista previa con errores por fila. guardar=true: crea solo las filas válidas.
 */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  let body: { filas?: EntradaRegistro[]; guardar?: boolean };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const filas = Array.isArray(body.filas) ? body.filas : [];
  if (!filas.length) return NextResponse.json({ error: 'El archivo no trae trabajadores.' }, { status: 400 });
  if (filas.length > MAX_FILAS) {
    return NextResponse.json({ error: `Máximo ${MAX_FILAS} trabajadores por carga.` }, { status: 400 });
  }
  const guardar = body.guardar === true;

  const [cat, existentes] = await Promise.all([cargarCatalogosRegistro(db), indiceCedulasExistentes(db)]);
  const vistas = new Map<string, number>();
  const resultados: FilaResultado[] = [];
  const validadas = filas.map((f, i) => {
    const v = validarRegistro(f ?? { nombre: '', cedula: '' }, cat);
    const k = digitosCedula(v.cedula);
    if (k) {
      const dup = existentes.get(k);
      if (dup) v.errores.push(`Cédula ya registrada: ${dup.nombre || dup.id}`);
      const previa = vistas.get(k);
      if (previa != null) v.errores.push(`Cédula repetida en el archivo (fila ${previa})`);
      else vistas.set(k, i + 2);
    }
    return v;
  });

  const actorId = (acceso as { userId?: string | null }).userId ?? null;
  for (let i = 0; i < validadas.length; i++) {
    const v = validadas[i]!;
    const base: FilaResultado = {
      fila: i + 2,
      nombre: v.nombre,
      cedula: v.cedula || String(filas[i]?.cedula ?? ''),
      tipo: v.tipo,
      cargo: v.tipo === 'oficina' ? v.cargo_oficina : v.cargo ? `${v.cargo.codigo} ${v.cargo.nombre}` : String(filas[i]?.cargo_codigo ?? ''),
      entidad: v.entidad_nombre ?? '',
      obra: v.obra_nombre ?? '',
      estado: v.errores.length ? 'error' : 'ok',
      errores: v.errores,
      avisos: v.avisos,
    };
    if (guardar && !v.errores.length) {
      const creado = await crearTrabajadorRegistrado(db, v, { actorId, origen: 'importacion' });
      if ('error' in creado) {
        base.estado = 'error';
        base.errores = [creado.error];
      } else {
        base.estado = 'creado';
        base.empleado_id = creado.id;
        existentes.set(digitosCedula(v.cedula), { id: creado.id, nombre: v.nombre, cedula: v.cedula });
      }
    }
    resultados.push(base);
  }

  return NextResponse.json({
    guardar,
    total: resultados.length,
    validas: resultados.filter((r) => r.estado === 'ok').length,
    creadas: resultados.filter((r) => r.estado === 'creado').length,
    con_error: resultados.filter((r) => r.estado === 'error').length,
    resultados,
  });
}
