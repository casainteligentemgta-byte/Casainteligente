import { FERIADOS_BANCARIOS_VE } from '@/lib/finanzas/feriadosBancariosVE';

/**
 * Feriados que cuentan para la asistencia y la nómina semanal de obra.
 *
 * Fuente configurable por entidad (rrhh_feriados_politica.fuente):
 * - 'lottt'           solo feriados nacionales de la LOTTT art. 184 (rrhh_feriados, ámbito nacional). Por defecto.
 * - 'lottt_bancarios' LOTTT + calendario bancario SUDEBAN (lib/finanzas/feriadosBancariosVE).
 * - 'personalizada'   lista propia de la entidad o su convención (rrhh_feriados_entidad).
 *
 * La planilla de asistencia facial, la asistencia diaria y el resumen semanal que
 * prefija la nómina usan esta misma lista, para que no se separen.
 */

export type FuenteFeriados = 'lottt' | 'lottt_bancarios' | 'personalizada';
export const FUENTES_FERIADOS: readonly FuenteFeriados[] = ['lottt', 'lottt_bancarios', 'personalizada'];
export const FUENTE_FERIADOS_DEFECTO: FuenteFeriados = 'lottt';

export function esFuenteFeriados(v: unknown): v is FuenteFeriados {
  return typeof v === 'string' && (FUENTES_FERIADOS as readonly string[]).includes(v);
}

/** Feriados nacionales LOTTT art. 184, 2026 y 2027 (misma carga que la migración 450). Respaldo si falta la tabla. */
export const FERIADOS_LOTTT_RESPALDO: ReadonlyArray<{ fecha: string; nombre: string }> = [
  { fecha: '2026-01-01', nombre: 'Año Nuevo' },
  { fecha: '2026-02-16', nombre: 'Lunes de Carnaval' },
  { fecha: '2026-02-17', nombre: 'Martes de Carnaval' },
  { fecha: '2026-04-02', nombre: 'Jueves Santo' },
  { fecha: '2026-04-03', nombre: 'Viernes Santo' },
  { fecha: '2026-04-19', nombre: 'Declaración de la Independencia' },
  { fecha: '2026-05-01', nombre: 'Día del Trabajador' },
  { fecha: '2026-06-24', nombre: 'Batalla de Carabobo' },
  { fecha: '2026-07-05', nombre: 'Día de la Independencia' },
  { fecha: '2026-07-24', nombre: 'Natalicio del Libertador' },
  { fecha: '2026-10-12', nombre: 'Día de la Resistencia Indígena' },
  { fecha: '2026-12-24', nombre: 'Nochebuena' },
  { fecha: '2026-12-25', nombre: 'Navidad' },
  { fecha: '2026-12-31', nombre: 'Fin de Año' },
  { fecha: '2027-01-01', nombre: 'Año Nuevo' },
  { fecha: '2027-02-08', nombre: 'Lunes de Carnaval' },
  { fecha: '2027-02-09', nombre: 'Martes de Carnaval' },
  { fecha: '2027-03-25', nombre: 'Jueves Santo' },
  { fecha: '2027-03-26', nombre: 'Viernes Santo' },
  { fecha: '2027-04-19', nombre: 'Declaración de la Independencia' },
  { fecha: '2027-05-01', nombre: 'Día del Trabajador' },
  { fecha: '2027-06-24', nombre: 'Batalla de Carabobo' },
  { fecha: '2027-07-05', nombre: 'Día de la Independencia' },
  { fecha: '2027-07-24', nombre: 'Natalicio del Libertador' },
  { fecha: '2027-10-12', nombre: 'Día de la Resistencia Indígena' },
  { fecha: '2027-12-24', nombre: 'Nochebuena' },
  { fecha: '2027-12-25', nombre: 'Navidad' },
  { fecha: '2027-12-31', nombre: 'Fin de Año' },
];

export type FeriadoLista = { fecha: string; nombre: string };

/** Arma la lista según la fuente. Función pura (sin base de datos). */
export function combinarFeriados(
  fuente: FuenteFeriados,
  lottt: ReadonlyArray<FeriadoLista>,
  personalizada: ReadonlyArray<FeriadoLista> = [],
): Map<string, string> {
  const m = new Map<string, string>();
  const add = (f: FeriadoLista) => {
    const fecha = String(f.fecha).slice(0, 10);
    if (!m.has(fecha)) m.set(fecha, f.nombre);
  };
  if (fuente === 'personalizada') {
    personalizada.forEach(add);
    return m;
  }
  lottt.forEach(add);
  if (fuente === 'lottt_bancarios') FERIADOS_BANCARIOS_VE.forEach(add);
  return m;
}

export type PoliticaFeriados = {
  fuente: FuenteFeriados;
  entidad_id: string | null;
  feriados: Map<string, string>;
};

async function entidadDeProyecto(db: any, proyectoId: string | null | undefined): Promise<string | null> {
  if (!proyectoId) return null;
  const { data } = await db.from('ci_proyectos').select('entidad_id').eq('id', proyectoId).maybeSingle();
  const e = (data as { entidad_id?: string | null } | null)?.entidad_id;
  return e ? String(e) : null;
}

/**
 * Lista de feriados aplicable a una obra (por su proyecto) o a una entidad.
 * Si faltan las tablas de la migración 450/452, usa la lista LOTTT de respaldo.
 */
export async function cargarFeriadosLaborales(
  db: any,
  opts: { proyectoId?: string | null; entidadId?: string | null },
): Promise<PoliticaFeriados> {
  const entidadId = opts.entidadId ? String(opts.entidadId) : await entidadDeProyecto(db, opts.proyectoId);

  let fuente: FuenteFeriados = FUENTE_FERIADOS_DEFECTO;
  if (entidadId) {
    const pol = await db.from('rrhh_feriados_politica').select('fuente').eq('entidad_id', entidadId).maybeSingle();
    if (!pol.error && esFuenteFeriados(pol.data?.fuente)) fuente = pol.data.fuente;
  }

  let lottt: FeriadoLista[] = [];
  const fr = await db.from('rrhh_feriados').select('fecha,nombre,ambito,activo').eq('activo', true).limit(2000);
  if (fr.error) {
    lottt = FERIADOS_LOTTT_RESPALDO.slice();
  } else {
    lottt = ((fr.data ?? []) as Array<{ fecha: string; nombre: string; ambito: string | null }>)
      .filter((f) => (f.ambito ?? 'nacional') === 'nacional')
      .map((f) => ({ fecha: String(f.fecha).slice(0, 10), nombre: f.nombre }));
  }

  let propia: FeriadoLista[] = [];
  if (fuente === 'personalizada' && entidadId) {
    const pe = await db
      .from('rrhh_feriados_entidad')
      .select('fecha,nombre,activo')
      .eq('entidad_id', entidadId)
      .eq('activo', true)
      .limit(2000);
    propia = ((pe.data ?? []) as Array<{ fecha: string; nombre: string }>).map((f) => ({
      fecha: String(f.fecha).slice(0, 10),
      nombre: f.nombre,
    }));
  }

  // Lista propia vacía (todavía sin cargar): se usa la LOTTT para no dejar la entidad sin feriados.
  const efectiva: FuenteFeriados = fuente === 'personalizada' && propia.length === 0 ? 'lottt' : fuente;

  return { fuente, entidad_id: entidadId, feriados: combinarFeriados(efectiva, lottt, propia) };
}

export function feriadosComoLista(m: Map<string, string>): FeriadoLista[] {
  return Array.from(m.entries())
    .map(([fecha, nombre]) => ({ fecha, nombre }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
}
