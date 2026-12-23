import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { celularParaInserto } from '@/lib/registro/ciEmpleadosCelular';
import { nombresLegadoDesdeTextoLibre } from '@/lib/registro/ciEmpleadosNombresLegado';
import { tipoVacantePorNivel } from '@/lib/constants/cargosObreros';
import { registrarEtapa } from '@/lib/rrhh/captacion/server';
import {
  CLAVE_REGISTRO_NOMINA,
  CODIGO_OFICINA,
  digitosCedula,
  type Catalogos,
  type RegistroNomina,
  type RegistroValidado,
} from '@/lib/rrhh/registroTrabajadores';

export async function cargarCatalogosRegistro(db: SupabaseClient): Promise<Catalogos> {
  const [{ data: entidades }, { data: proyectos }] = await Promise.all([
    db.from('ci_entidades').select('id,nombre').limit(300),
    db.from('ci_proyectos').select('id,nombre,entidad_id').order('nombre').limit(800),
  ]);
  return {
    entidades: ((entidades ?? []) as Array<{ id: string; nombre: string | null }>).map((e) => ({
      id: e.id,
      nombre: String(e.nombre ?? '').trim() || 'Sin nombre',
    })),
    proyectos: ((proyectos ?? []) as Array<{ id: string; nombre: string | null; entidad_id: string | null }>).map((p) => ({
      id: p.id,
      nombre: String(p.nombre ?? '').trim() || 'Sin nombre',
      entidad_id: p.entidad_id,
    })),
  };
}

export type ExistenteCedula = { id: string; nombre: string; cedula: string };

/** Índice de cédulas existentes (solo dígitos) en ci_empleados. */
export async function indiceCedulasExistentes(db: SupabaseClient): Promise<Map<string, ExistenteCedula>> {
  const map = new Map<string, ExistenteCedula>();
  const { data } = await db.from('ci_empleados').select('id,nombre_completo,cedula,documento').limit(20000);
  for (const e of (data ?? []) as Array<{ id: string; nombre_completo: string | null; cedula: string | null; documento: string | null }>) {
    for (const raw of [e.cedula, e.documento]) {
      const k = digitosCedula(raw);
      if (k && !map.has(k)) map.set(k, { id: e.id, nombre: String(e.nombre_completo ?? '').trim(), cedula: String(raw ?? '') });
    }
  }
  return map;
}

function registroNominaDe(v: RegistroValidado, origen: RegistroNomina['origen']): RegistroNomina {
  return {
    tipo: v.tipo,
    frecuencia_pago: v.frecuencia_pago,
    banco: v.banco || null,
    tipo_cuenta: v.tipo_cuenta || null,
    numero_cuenta: v.numero_cuenta || null,
    pago_movil: v.pago_movil || null,
    salario_mensual: v.tipo === 'oficina' ? v.salario_mensual : null,
    salario_mensual_moneda: v.tipo === 'oficina' ? v.salario_mensual_moneda : null,
    registrado_at: new Date().toISOString(),
    origen,
  };
}

/** Crea el trabajador real en ci_empleados + su ficha de liquidación (fecha de ingreso y modalidad). */
export async function crearTrabajadorRegistrado(
  db: SupabaseClient,
  v: RegistroValidado,
  opts: { actorId?: string | null; origen: RegistroNomina['origen'] },
): Promise<{ id: string } | { error: string }> {
  const token = randomUUID();
  const esOficina = v.tipo === 'oficina';
  const cargoNombre = esOficina ? v.cargo_oficina : v.cargo!.nombre;
  const hoja = {
    [CLAVE_REGISTRO_NOMINA]: registroNominaDe(v, opts.origen),
    contratacion: { cargoUOficio: cargoNombre },
    datosPersonales: {
      cedulaIdentidad: v.cedula,
      celular: v.telefono,
      fechaNacimiento: v.fecha_nacimiento ?? '',
      direccionDomicilio: v.direccion,
    },
  };
  const row: Record<string, unknown> = {
    nombre_completo: v.nombre,
    nombres: nombresLegadoDesdeTextoLibre(v.nombre),
    cedula: v.cedula,
    documento: v.cedula,
    telefono: v.telefono || null,
    celular: celularParaInserto(v.telefono),
    fecha_nacimiento: v.fecha_nacimiento,
    fecha_nacimiento_date: v.fecha_nacimiento,
    direccion_habitacion: v.direccion || null,
    direccion_domicilio: v.direccion || null,
    contacto_emergencia_nombre: v.contacto_emergencia_nombre || null,
    contacto_emergencia_telefono: v.contacto_emergencia_telefono || null,
    entidad_id: v.entidad_id,
    proyecto_modulo_id: v.proyecto_id,
    cargo_codigo: esOficina ? CODIGO_OFICINA : v.cargo!.codigo,
    cargo_nombre: cargoNombre,
    cargo_nivel: esOficina ? null : v.cargo!.nivel,
    tipo_vacante: esOficina ? null : tipoVacantePorNivel(v.cargo!.nivel),
    cargo: cargoNombre,
    rol_buscado: cargoNombre,
    rol_examen: esOficina ? 'tecnico' : 'obrero',
    // Registrado directamente por RRHH: ya es trabajador, no candidato.
    estado: 'activo',
    estado_proceso: 'cv_completado',
    estatus: v.proyecto_id ? 'asignado' : 'disponible',
    join_date: v.fecha_ingreso,
    hoja_vida_obrero: hoja,
    token,
    token_registro: token,
    respuestas_personalidad: {},
    respuestas_logica: {},
  };
  const { data, error } = await db.from('ci_empleados').insert(row as never).select('id').single();
  if (error || !data) return { error: error?.message ?? 'No se pudo guardar el trabajador.' };
  const id = (data as { id: string }).id;

  const { error: errLiq } = await db.from('rrhh_liquidacion_trabajador').upsert(
    {
      empleado_id: id,
      entidad_id: v.entidad_id,
      fecha_ingreso: v.fecha_ingreso,
      modalidad_override: v.modalidad,
      updated_by: opts.actorId ?? null,
    } as never,
    { onConflict: 'empleado_id' },
  );
  if (errLiq) console.warn('[registro-trabajadores] rrhh_liquidacion_trabajador', errLiq.message);

  const et = await registrarEtapa(db, {
    empleadoId: id,
    etapa: 'contratado',
    actorId: opts.actorId ?? null,
    nota: `Registro directo de trabajador (${opts.origen === 'importacion' ? 'importación' : 'formulario'}).`,
  });
  if (et.error) console.warn('[registro-trabajadores] etapa', et.error);
  return { id };
}
