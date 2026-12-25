import { diaSemanaIso, fechaLocalVE } from '@/lib/rrhh/asistenciaFacial/tiempo';

export type MarcajeMotor = {
  id?: string;
  empleado_id: string | null;
  tipo: 'entrada' | 'salida';
  marcado_en: string;
  /** Marcación por PIN/cédula pendiente de revisión, o rechazada. */
  revision_estado?: 'no_aplica' | 'pendiente' | 'aprobado' | 'rechazado' | null;
  anulado?: boolean | null;
};

export type EstadoDia = 'presente' | 'ausente' | 'permiso' | 'reposo' | 'falta_injustificada';

export type ConfigMotor = {
  /** Jornada ordinaria diaria en horas (ci_config_nomina_legal.horas_jornada_diaria, 8). */
  horasJornada: number;
  /** Minutos de descanso a descontar si no hubo marcación de salida/entrada intermedia. */
  minutosDescanso: number;
  /** Redondeo hacia abajo de las horas extra, en minutos. */
  redondeoExtraMin: number;
  /** Minutos extra mínimos para contar horas extra. */
  toleranciaExtraMin: number;
  /**
   * Sábado, domingo o feriado trabajado: las horas que pasan de la jornada se pagan
   * también como hora extra, además del recargo del día (decisión de Luis, 25/12/2026).
   * Configurable por obra; por defecto sí.
   */
  extraEnDescansoFeriado: boolean;
};

export const CONFIG_MOTOR_DEFECTO: ConfigMotor = {
  horasJornada: 8,
  minutosDescanso: 0,
  redondeoExtraMin: 0,
  toleranciaExtraMin: 0,
  extraEnDescansoFeriado: true,
};

export type TipoDia = 'laborable' | 'sabado' | 'domingo' | 'feriado';

export type ResultadoDia = {
  empleado_id: string;
  fecha: string;
  tipo_dia: TipoDia;
  estado: EstadoDia;
  primera_entrada: string | null;
  ultima_salida: string | null;
  horas_trabajadas: number;
  horas_normales: number;
  horas_extra: number;
  sabado_trabajado: boolean;
  domingo_trabajado: boolean;
  feriado_trabajado: boolean;
  falta: boolean;
  /** Falta la salida (o hay una salida sin entrada). */
  incompleto: boolean;
  /** Hay marcaciones por PIN pendientes de revisión. */
  revisar: boolean;
  pares: number;
};

export function tipoDeDia(fecha: string, feriados: ReadonlySet<string>): TipoDia {
  if (feriados.has(fecha.slice(0, 10))) return 'feriado';
  const dow = diaSemanaIso(fecha);
  if (dow === 6) return 'sabado';
  if (dow === 0) return 'domingo';
  return 'laborable';
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Marcaciones válidas de un trabajador en un día local, ordenadas. */
export function marcajesDelDia(marcajes: readonly MarcajeMotor[], empleadoId: string, fecha: string): MarcajeMotor[] {
  return marcajes
    .filter(
      (m) =>
        m.empleado_id === empleadoId &&
        !m.anulado &&
        m.revision_estado !== 'rechazado' &&
        fechaLocalVE(m.marcado_en) === fecha,
    )
    .sort((a, b) => new Date(a.marcado_en).getTime() - new Date(b.marcado_en).getTime());
}

/**
 * Empareja entrada→salida en orden. Una entrada seguida de otra entrada deja la primera
 * sin salida (incompleto). Una salida sin entrada previa también marca incompleto.
 */
export function emparejar(ms: readonly MarcajeMotor[]): {
  minutos: number;
  pares: number;
  incompleto: boolean;
  primeraEntrada: string | null;
  ultimaSalida: string | null;
} {
  let minutos = 0;
  let pares = 0;
  let incompleto = false;
  let abierta: MarcajeMotor | null = null;
  let primeraEntrada: string | null = null;
  let ultimaSalida: string | null = null;
  for (const m of ms) {
    if (m.tipo === 'entrada') {
      if (!primeraEntrada) primeraEntrada = m.marcado_en;
      if (abierta) incompleto = true;
      abierta = m;
    } else {
      if (!abierta) {
        incompleto = true;
        continue;
      }
      const dt = (new Date(m.marcado_en).getTime() - new Date(abierta.marcado_en).getTime()) / 60_000;
      if (dt > 0) minutos += dt;
      pares += 1;
      ultimaSalida = m.marcado_en;
      abierta = null;
    }
  }
  if (abierta) incompleto = true;
  return { minutos, pares, incompleto, primeraEntrada, ultimaSalida };
}

export function calcularDia(args: {
  empleadoId: string;
  fecha: string;
  marcajes: readonly MarcajeMotor[];
  feriados: ReadonlySet<string>;
  config?: Partial<ConfigMotor>;
  /** Estado ya registrado a mano (permiso/reposo) en la asistencia diaria, si existe. */
  estadoManual?: EstadoDia | null;
}): ResultadoDia {
  const cfg: ConfigMotor = { ...CONFIG_MOTOR_DEFECTO, ...(args.config ?? {}) };
  const fecha = args.fecha.slice(0, 10);
  const tipo = tipoDeDia(fecha, args.feriados);
  const ms = marcajesDelDia(args.marcajes, args.empleadoId, fecha);
  const p = emparejar(ms);
  const revisar = ms.some((m) => m.revision_estado === 'pendiente');

  let horas = p.minutos / 60;
  if (p.pares === 1 && cfg.minutosDescanso > 0 && horas * 60 > cfg.minutosDescanso) {
    horas -= cfg.minutosDescanso / 60;
  }
  horas = Math.max(0, horas);

  const presente = ms.length > 0;
  let estado: EstadoDia;
  if (presente) estado = 'presente';
  else if (args.estadoManual === 'permiso' || args.estadoManual === 'reposo') estado = args.estadoManual;
  else if (args.estadoManual === 'presente') estado = 'presente';
  else if (tipo === 'laborable') estado = 'falta_injustificada';
  else estado = 'ausente';

  const jornada = cfg.horasJornada > 0 ? cfg.horasJornada : 8;
  let normales = 0;
  let extra = 0;
  if (estado === 'presente') {
    if (tipo === 'laborable') {
      normales = Math.min(horas, jornada);
      const excesoMin = Math.max(0, (horas - jornada) * 60);
      if (excesoMin >= cfg.toleranciaExtraMin) {
        const paso = cfg.redondeoExtraMin > 0 ? cfg.redondeoExtraMin : 0;
        const extraMin = paso ? Math.floor(excesoMin / paso) * paso : excesoMin;
        extra = extraMin / 60;
      }
    } else {
      // Sábado, domingo o feriado trabajado: el día se paga como descanso/feriado trabajado
      // (recargo del día en la nómina). Además, si extraEnDescansoFeriado (por defecto sí),
      // las horas por encima de la jornada se pagan también como hora extra.
      if (cfg.extraEnDescansoFeriado) {
        const excesoMin = Math.max(0, (horas - jornada) * 60);
        if (excesoMin >= cfg.toleranciaExtraMin) {
          const paso = cfg.redondeoExtraMin > 0 ? cfg.redondeoExtraMin : 0;
          const extraMin = paso ? Math.floor(excesoMin / paso) * paso : excesoMin;
          extra = extraMin / 60;
        }
      }
    }
  }

  return {
    empleado_id: args.empleadoId,
    fecha,
    tipo_dia: tipo,
    estado,
    primera_entrada: p.primeraEntrada,
    ultima_salida: p.ultimaSalida,
    horas_trabajadas: r2(horas),
    horas_normales: r2(normales),
    horas_extra: r2(extra),
    sabado_trabajado: estado === 'presente' && tipo === 'sabado',
    domingo_trabajado: estado === 'presente' && tipo === 'domingo',
    feriado_trabajado: estado === 'presente' && tipo === 'feriado',
    falta: estado === 'falta_injustificada',
    incompleto: p.incompleto,
    revisar,
    pares: p.pares,
  };
}

export type ResumenSemanaMotor = {
  empleado_id: string;
  dias_laborados: number;
  faltas: number;
  horas_normales: number;
  horas_extra: number;
  sabados_trabajados: number;
  domingos_trabajados: number;
  /** Sábado/domingo trabajados que no son feriado (art. 120), para la nómina. */
  dias_descanso_trabajado: number;
  dias_feriado_trabajados: number;
  dias_incompletos: number;
};

export function resumirSemanaMotor(empleadoId: string, dias: readonly ResultadoDia[]): ResumenSemanaMotor {
  const propios = dias.filter((d) => d.empleado_id === empleadoId);
  const sum = (f: (d: ResultadoDia) => number) => r2(propios.reduce((a, d) => a + f(d), 0));
  return {
    empleado_id: empleadoId,
    dias_laborados: Math.min(5, propios.filter((d) => d.tipo_dia === 'laborable' && d.estado === 'presente').length),
    faltas: propios.filter((d) => d.falta).length,
    horas_normales: sum((d) => d.horas_normales),
    horas_extra: sum((d) => d.horas_extra),
    sabados_trabajados: propios.filter((d) => d.sabado_trabajado).length,
    domingos_trabajados: propios.filter((d) => d.domingo_trabajado).length,
    dias_descanso_trabajado: propios.filter((d) => (d.sabado_trabajado || d.domingo_trabajado) && !d.feriado_trabajado).length,
    dias_feriado_trabajados: propios.filter((d) => d.feriado_trabajado).length,
    dias_incompletos: propios.filter((d) => d.incompleto).length,
  };
}

/** Siguiente tipo sugerido para una marcación: alterna según la última del día. */
export function siguienteTipo(ultimaDelDia: 'entrada' | 'salida' | null | undefined): 'entrada' | 'salida' {
  return ultimaDelDia === 'entrada' ? 'salida' : 'entrada';
}
