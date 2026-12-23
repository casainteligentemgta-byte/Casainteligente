import { cargoOficialPorCodigo } from '@/lib/constants/cargosObreros';
import { esOficinaRegistrado, leerRegistroNomina } from '@/lib/rrhh/registroTrabajadores';
import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { clasificarEstadoFicha, type EstadoFicha } from '@/lib/rrhh/asistencia/clasificarEstado';
import { esEtapaCandidato, type EtapaCandidato } from '@/lib/rrhh/captacion/etapas';
import { esErrorTablaCaptacion } from '@/lib/rrhh/captacion/server';
import { ordenarEntidadesDimaquinasPrimero } from '@/lib/rrhh/captacion/server';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';

export const dynamic = 'force-dynamic';

const EMP_SELECT =
  'id,nombre_completo,cedula,documento,celular,telefono,cargo_codigo,cargo_nombre,cargo_nivel,estado_proceso,estado,estatus,entidad_id,proyecto_modulo_id,hoja_vida_obrero,created_at';

type Emp = {
  id: string;
  nombre_completo: string | null;
  cedula: string | null;
  documento: string | null;
  celular: string | null;
  telefono: string | null;
  cargo_codigo: string | null;
  cargo_nombre: string | null;
  cargo_nivel: number | null;
  estado_proceso: string | null;
  estado: string | null;
  estatus: string | null;
  entidad_id: string | null;
  proyecto_modulo_id: string | null;
  hoja_vida_obrero?: unknown;
  created_at: string;
};

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;

  const q = new URL(req.url).searchParams;
  const entidadId = (q.get('entidad_id') ?? q.get('entidad') ?? '').trim();
  const proyectoId = (q.get('proyecto_id') ?? q.get('proyecto') ?? q.get('proyecto_modulo') ?? '').trim();
  const oficio = (q.get('oficio') ?? '').trim().toLowerCase();
  const estadoFiltro = (q.get('estado') ?? '').trim().toLowerCase() as EstadoFicha | '';
  const texto = (q.get('q') ?? '').trim().toLowerCase();

  let query = db.from('ci_empleados').select(EMP_SELECT).order('nombre_completo', { ascending: true }).limit(1500);
  if (entidadId) query = query.eq('entidad_id', entidadId);
  if (proyectoId) query = query.eq('proyecto_modulo_id', proyectoId);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const empleados = (data ?? []) as Emp[];
  const ids = empleados.map((e) => e.id);

  const etapasMap = new Map<string, EtapaCandidato>();
  const conContrato = new Set<string>();
  if (ids.length) {
    const { data: etapas, error: eEt } = await db
      .from('rrhh_candidato_etapas')
      .select('empleado_id,etapa,created_at')
      .in('empleado_id', ids)
      .order('created_at', { ascending: false });
    if (eEt && !esErrorTablaCaptacion(eEt.message)) {
      /* pipeline opcional */
    } else if (!eEt) {
      for (const r of (etapas ?? []) as Array<{ empleado_id: string; etapa: string }>) {
        if (!etapasMap.has(r.empleado_id) && esEtapaCandidato(r.etapa)) {
          etapasMap.set(r.empleado_id, r.etapa);
        }
      }
    }
    const { data: contrs } = await db
      .from('ci_contratos_empleado_obra')
      .select('empleado_id')
      .in('empleado_id', ids);
    for (const r of (contrs ?? []) as Array<{ empleado_id: string }>) conContrato.add(r.empleado_id);
  }

  const { data: entidades } = await db.from('ci_entidades').select('id,nombre').limit(200);
  const { data: proyectos } = await db.from('ci_proyectos').select('id,nombre,entidad_id').order('nombre').limit(500);
  const entById = new Map(
    ((entidades ?? []) as Array<{ id: string; nombre: string }>).map((e) => [e.id, e.nombre]),
  );
  const proyById = new Map(
    ((proyectos ?? []) as Array<{ id: string; nombre: string }>).map((p) => [p.id, p.nombre]),
  );

  const filas = empleados
    .map((e) => {
      const etapa = etapasMap.get(e.id) ?? null;
      const estadoFicha = clasificarEstadoFicha({
        estado: e.estado,
        estatus: e.estatus,
        estado_proceso: e.estado_proceso,
        etapa,
        tiene_contrato: conContrato.has(e.id),
      });
      const oficioTxt = [e.cargo_codigo, e.cargo_nombre].filter(Boolean).join(' ').trim();
      return {
        id: e.id,
        nombre: (e.nombre_completo ?? '').trim() || 'Sin nombre',
        cedula: (e.cedula ?? e.documento ?? '').trim(),
        oficio: oficioTxt,
        cargo_codigo: e.cargo_codigo,
        tipo: esOficinaRegistrado(e) ? 'oficina' : 'obrero',
        frecuencia_pago: leerRegistroNomina(e.hoja_vida_obrero)?.frecuencia_pago ?? null,
        cargo_sin_codigo: !esOficinaRegistrado(e) && !cargoOficialPorCodigo(e.cargo_codigo),
        cargo_nivel: e.cargo_nivel,
        estado: estadoFicha,
        etapa,
        estatus_cuadrilla: e.estatus,
        entidad_id: e.entidad_id,
        entidad_nombre: e.entidad_id ? entById.get(e.entidad_id) ?? null : null,
        proyecto_id: e.proyecto_modulo_id,
        obra_nombre: e.proyecto_modulo_id ? proyById.get(e.proyecto_modulo_id) ?? null : null,
        created_at: e.created_at,
      };
    })
    .filter((f) => {
      if (estadoFiltro && f.estado !== estadoFiltro) return false;
      if (oficio && !f.oficio.toLowerCase().includes(oficio)) return false;
      if (texto) {
        const blob = `${f.nombre} ${f.cedula} ${f.oficio} ${f.obra_nombre ?? ''}`.toLowerCase();
        if (!blob.includes(texto)) return false;
      }
      return true;
    });

  const oficios = Array.from(new Set(filas.map((f) => f.oficio).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'es'),
  );

  return NextResponse.json({
    trabajadores: filas,
    entidades: ordenarEntidadesDimaquinasPrimero((entidades ?? []) as Array<{ nombre?: string | null }>),
    proyectos: proyectos ?? [],
    oficios,
  });
}
