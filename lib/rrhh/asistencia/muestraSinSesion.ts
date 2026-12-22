import type { EstadoAsistencia } from '@/lib/rrhh/asistencia/estados';
import { fechasDeSemanaIso, resumirSemanaEmpleado } from '@/lib/rrhh/asistencia/resumenSemanal';
import { lunesDeSemanaIso } from '@/lib/nomina/semanaIsoNomina';

/** Respuesta de API sin sesión / sin Supabase: pintar la UI local, no datos reales. */
export function respuestaPideMuestraLocal(res: Response, body?: { code?: string }): boolean {
  if (res.status === 401) return true;
  if (res.status === 503) return true;
  const code = String(body?.code ?? '');
  return code === 'SIN_SESION' || code === 'SUPABASE_ADMIN_CONFIG' || code === 'SIN_SUPABASE';
}

const LUNES_MUESTRA = '2026-08-03';

export const MUESTRA_SITIO = {
  proyecto_id: 'muestra-proyecto',
  obra_id: 'muestra-obra',
  obra_nombre: 'Obra de muestra',
  proyecto_nombre: 'DIMAQUINAS (muestra)',
  entidad_id: 'muestra-entidad',
};

export const MUESTRA_TRABAJADORES_DIA = [
  {
    id: 'muestra-1',
    nombre: 'Obrero de muestra',
    cedula: 'V-00.000.001',
    oficio: 'Ayudante',
    marca: {
      estado: 'presente' as EstadoAsistencia,
      horas_extra: 2,
      nocturno: false,
      nota: null as string | null,
      primera_entrada: `${LUNES_MUESTRA}T07:00:00`,
      ultima_salida: `${LUNES_MUESTRA}T16:00:00`,
    },
  },
  {
    id: 'muestra-2',
    nombre: 'Oficial de muestra',
    cedula: 'V-00.000.002',
    oficio: 'Oficial',
    marca: null,
  },
];

export const MUESTRA_LISTA_TRABAJADORES = [
  {
    id: 'muestra-1',
    nombre: 'Obrero de muestra',
    cedula: 'V-00.000.001',
    oficio: 'Ayudante',
    estado: 'activo' as const,
    entidad_id: 'muestra-entidad',
    entidad_nombre: 'DIMAQUINAS',
    proyecto_id: 'muestra-proyecto',
    obra_nombre: 'Obra de muestra',
  },
  {
    id: 'muestra-2',
    nombre: 'Candidato de muestra',
    cedula: 'V-00.000.003',
    oficio: 'Cabillero',
    estado: 'candidato' as const,
    entidad_id: 'muestra-entidad',
    entidad_nombre: 'DIMAQUINAS',
    proyecto_id: null,
    obra_nombre: null,
  },
];

export function muestraFichaTrabajador(empleadoId: string) {
  const lunes = LUNES_MUESTRA;
  const marcas = [
    {
      empleado_id: empleadoId,
      fecha: '2026-08-03',
      estado: 'presente' as EstadoAsistencia,
      horas_extra: 2,
      horas_nocturnas: 0,
      nocturno: false,
      feriado: false,
    },
    {
      empleado_id: empleadoId,
      fecha: '2026-08-04',
      estado: 'presente' as EstadoAsistencia,
      horas_extra: 0,
      horas_nocturnas: 3,
      nocturno: true,
      feriado: false,
    },
    {
      empleado_id: empleadoId,
      fecha: '2026-08-05',
      estado: 'reposo' as EstadoAsistencia,
      horas_extra: 0,
      horas_nocturnas: 0,
      nocturno: false,
      feriado: false,
    },
  ];
  const semana_actual = resumirSemanaEmpleado(empleadoId, lunes, marcas);
  return {
    trabajador: {
      id: empleadoId,
      nombre: 'Obrero de muestra',
      cedula: 'V-00.000.001',
      whatsapp: '—',
      email: '—',
      oficio: 'Ayudante',
      cargo_nivel: 2,
      estatus_cuadrilla: 'Cuadrilla A',
      estado: 'activo' as const,
      entidad_nombre: 'DIMAQUINAS',
      obra_nombre: 'Obra de muestra',
      proyecto_id: 'muestra-proyecto',
      foto_url: null,
    },
    etapa: 'contratado' as const,
    documentos: [
      { tipo: 'cedula' as const, estado: 'validado', url: null },
      { tipo: 'rif' as const, estado: 'cargado', url: null },
      { tipo: 'certificados' as const, estado: 'pendiente', url: null },
      { tipo: 'antecedentes_penales' as const, estado: 'pendiente', url: null },
      { tipo: 'examen_preempleo' as const, estado: 'pendiente', url: null },
    ],
    historial: [
      { etapa: 'postulado', nota: 'Muestra local', created_at: '2026-07-01T12:00:00.000Z' },
      { etapa: 'contratado', nota: null, created_at: '2026-07-20T12:00:00.000Z' },
    ],
    contratos: [{ id: 'muestra-cto', estado: 'vigente', pdf_url: '#', fecha_ingreso: '2026-07-20' }],
    parafiscales: [
      { organismo: 'IVSS', estado: 'inscrito', numero: '—', fecha: '2026-07-22', soporte_url: null, soporte_path: '' },
      { organismo: 'FAOV', estado: 'pendiente', numero: '', fecha: '', soporte_url: null, soporte_path: '' },
      { organismo: 'INCES', estado: 'pendiente', numero: '', fecha: '', soporte_url: null, soporte_path: '' },
    ],
    tabulador: { cargo_nombre: 'Ayudante', nivel_salarial: 2, salario_base_mensual: 0 },
    asistencia: { semana_actual, ultimas_4: [semana_actual] },
    recibos: [
      {
        id: 'muestra-recibo',
        estado: 'generado',
        neto_usd: 120,
        neto_ves: 24000,
        semana_inicio: lunes,
        pdf_url: '#',
        observacion_nota: null,
      },
    ],
    muestra: true,
  };
}

export function muestraCierreSemanal() {
  const lunes = lunesDeSemanaIso(LUNES_MUESTRA);
  const fechas = fechasDeSemanaIso(lunes);
  const marcas = [
    {
      empleado_id: 'muestra-1',
      fecha: '2026-08-03',
      estado: 'presente' as EstadoAsistencia,
      horas_extra: 2,
      horas_nocturnas: 0,
      nocturno: false,
      feriado: false,
    },
    {
      empleado_id: 'muestra-1',
      fecha: '2026-08-04',
      estado: 'presente' as EstadoAsistencia,
      horas_extra: 0,
      horas_nocturnas: 4,
      nocturno: true,
      feriado: false,
    },
    {
      empleado_id: 'muestra-2',
      fecha: '2026-08-03',
      estado: 'falta_injustificada' as EstadoAsistencia,
      horas_extra: 0,
      horas_nocturnas: 0,
      nocturno: false,
      feriado: false,
    },
  ];
  const r1 = resumirSemanaEmpleado('muestra-1', lunes, marcas);
  const r2 = resumirSemanaEmpleado('muestra-2', lunes, marcas);
  return {
    sitio: MUESTRA_SITIO,
    fechas,
    semana: lunes,
    trabajadores: [
      {
        id: 'muestra-1',
        nombre: 'Obrero de muestra',
        oficio: 'Ayudante',
        resumen: r1,
        prefill: {
          empleado_id: 'muestra-1',
          dias_laborados: r1.dias_laborables,
          horas_extra: r1.horas_extra,
          horas_nocturnas: r1.horas_nocturnas,
          dias_feriado: r1.dias_feriado,
          dias_feriado_trabajados: r1.dias_feriado_trabajados,
          dias_descanso_trabajado: r1.dias_descanso_trabajado,
          fuente: 'asistencia' as const,
        },
      },
      {
        id: 'muestra-2',
        nombre: 'Oficial de muestra',
        oficio: 'Oficial',
        resumen: r2,
        prefill: {
          empleado_id: 'muestra-2',
          dias_laborados: r2.dias_laborables,
          horas_extra: r2.horas_extra,
          horas_nocturnas: r2.horas_nocturnas,
          dias_feriado: r2.dias_feriado,
          dias_feriado_trabajados: r2.dias_feriado_trabajados,
          dias_descanso_trabajado: r2.dias_descanso_trabajado,
          fuente: 'asistencia' as const,
        },
      },
    ],
  };
}
