import { CARGOS_OBREROS, cargoOficialPorCodigo } from '@/lib/constants/cargosObreros';

/**
 * Cargos a los que se puede aspirar desde el enlace público de hoja de vida + test,
 * y la familia de test que le corresponde a cada uno.
 *
 * - Obreros: los cargos del tabulador de la convención (código «nivel.orden»).
 * - Oficina y técnicos: códigos propios OF-* / TEC-*, porque no están en el tabulador.
 */

export type FamiliaTest =
  | 'ayudante'
  | 'albanil'
  | 'electricista'
  | 'plomero'
  | 'carpintero'
  | 'herrero'
  | 'operador'
  | 'chofer'
  | 'maestro_obra'
  | 'pintor'
  | 'vigilante'
  | 'deposito'
  | 'mecanico'
  | 'domotica'
  | 'cctv'
  | 'alarmas'
  | 'redes'
  | 'administracion'
  | 'ventas'
  | 'compras';

export type GrupoCargo = 'obra' | 'tecnico' | 'oficina';

export const FAMILIAS_TEST: Array<{ familia: FamiliaTest; nombre: string; grupo: GrupoCargo }> = [
  { familia: 'ayudante', nombre: 'Ayudante / obrero general', grupo: 'obra' },
  { familia: 'albanil', nombre: 'Albañilería', grupo: 'obra' },
  { familia: 'electricista', nombre: 'Electricidad de obra', grupo: 'obra' },
  { familia: 'plomero', nombre: 'Plomería', grupo: 'obra' },
  { familia: 'carpintero', nombre: 'Carpintería', grupo: 'obra' },
  { familia: 'herrero', nombre: 'Herrería, soldadura y cabillas', grupo: 'obra' },
  { familia: 'operador', nombre: 'Operadores de equipos', grupo: 'obra' },
  { familia: 'chofer', nombre: 'Choferes', grupo: 'obra' },
  { familia: 'maestro_obra', nombre: 'Maestro de obra / caporal', grupo: 'obra' },
  { familia: 'pintor', nombre: 'Pintura e impermeabilización', grupo: 'obra' },
  { familia: 'vigilante', nombre: 'Vigilancia', grupo: 'obra' },
  { familia: 'deposito', nombre: 'Depósito y almacén', grupo: 'obra' },
  { familia: 'mecanico', nombre: 'Mecánica', grupo: 'obra' },
  { familia: 'domotica', nombre: 'Técnico de domótica', grupo: 'tecnico' },
  { familia: 'cctv', nombre: 'Técnico de CCTV', grupo: 'tecnico' },
  { familia: 'alarmas', nombre: 'Técnico de alarmas', grupo: 'tecnico' },
  { familia: 'redes', nombre: 'Técnico de redes', grupo: 'tecnico' },
  { familia: 'administracion', nombre: 'Administración', grupo: 'oficina' },
  { familia: 'ventas', nombre: 'Ventas', grupo: 'oficina' },
  { familia: 'compras', nombre: 'Compras', grupo: 'oficina' },
];

export const CARGOS_NO_TABULADOR: Array<{ codigo: string; nombre: string; grupo: GrupoCargo; familia: FamiliaTest }> = [
  { codigo: 'TEC-DOM', nombre: 'TÉCNICO DE DOMÓTICA', grupo: 'tecnico', familia: 'domotica' },
  { codigo: 'TEC-ELE', nombre: 'TÉCNICO ELECTRICISTA (INSTALACIONES)', grupo: 'tecnico', familia: 'electricista' },
  { codigo: 'TEC-CCTV', nombre: 'TÉCNICO DE CCTV', grupo: 'tecnico', familia: 'cctv' },
  { codigo: 'TEC-ALA', nombre: 'TÉCNICO DE ALARMAS', grupo: 'tecnico', familia: 'alarmas' },
  { codigo: 'TEC-RED', nombre: 'TÉCNICO DE REDES', grupo: 'tecnico', familia: 'redes' },
  { codigo: 'OF-ADM', nombre: 'ADMINISTRACIÓN', grupo: 'oficina', familia: 'administracion' },
  { codigo: 'OF-VEN', nombre: 'VENTAS', grupo: 'oficina', familia: 'ventas' },
  { codigo: 'OF-COM', nombre: 'COMPRAS', grupo: 'oficina', familia: 'compras' },
];

const FAMILIA_POR_CODIGO: Record<string, FamiliaTest> = {
  '1.1': 'ayudante', '2.1': 'ayudante', '2.5': 'ayudante', '2.6': 'ayudante', '2.7': 'ayudante',
  '2.8': 'ayudante', '2.9': 'ayudante', '2.10': 'ayudante', '7.15': 'ayudante',
  '1.2': 'vigilante',
  '2.2': 'deposito', '5.24': 'deposito',
  '2.3': 'chofer', '3.13': 'chofer', '4.3': 'chofer', '5.9': 'chofer', '6.2': 'chofer', '6.3': 'chofer',
  '6.4': 'chofer', '6.7': 'chofer', '7.10': 'chofer',
  '2.4': 'operador', '3.11': 'operador', '3.12': 'operador', '3.14': 'operador', '3.15': 'operador',
  '3.22': 'operador', '4.1': 'operador', '4.2': 'operador', '4.4': 'operador', '4.7': 'operador',
  '5.10': 'operador', '5.11': 'operador', '5.12': 'operador', '5.13': 'operador', '5.14': 'operador',
  '6.5': 'operador', '6.6': 'operador', '7.14': 'operador', '8.2': 'operador', '8.3': 'operador',
  '8.4': 'operador', '8.5': 'operador', '8.6': 'operador', '8.7': 'operador', '8.10': 'operador',
  '8.11': 'operador',
  '3.1': 'maestro_obra', '7.9': 'maestro_obra', '7.12': 'maestro_obra', '9.1': 'maestro_obra',
  '3.2': 'albanil', '3.7': 'albanil', '5.1': 'albanil', '5.6': 'albanil', '5.23': 'albanil', '7.1': 'albanil',
  '7.6': 'albanil',
  '3.3': 'carpintero', '5.2': 'carpintero', '6.1': 'carpintero', '7.2': 'carpintero',
  '3.4': 'herrero', '3.10': 'herrero', '3.19': 'herrero', '3.20': 'herrero', '4.6': 'herrero', '5.3': 'herrero',
  '5.17': 'herrero', '5.18': 'herrero', '5.19': 'herrero', '5.20': 'herrero', '5.26': 'herrero', '7.3': 'herrero',
  '7.11': 'herrero', '8.1': 'herrero',
  '3.5': 'plomero', '5.4': 'plomero', '7.4': 'plomero', '5.25': 'plomero',
  '3.6': 'electricista', '3.21': 'electricista', '5.5': 'electricista', '5.21': 'electricista', '5.22': 'electricista',
  '7.5': 'electricista', '7.13': 'electricista',
  '3.8': 'pintor', '3.9': 'pintor', '5.7': 'pintor', '5.8': 'pintor', '7.7': 'pintor', '7.8': 'pintor',
  '3.16': 'mecanico', '3.17': 'mecanico', '3.18': 'mecanico', '4.5': 'mecanico', '5.15': 'mecanico',
  '5.16': 'mecanico', '8.8': 'mecanico', '8.9': 'mecanico', '9.2': 'mecanico',
};

export type CargoPostulacion = {
  codigo: string;
  nombre: string;
  grupo: GrupoCargo;
  familia: FamiliaTest;
  /** Nivel del tabulador (solo obreros). */
  nivel: number | null;
  /** true si el código es del tabulador de obreros. */
  tabulador: boolean;
};

export const CARGOS_POSTULACION: CargoPostulacion[] = [
  ...CARGOS_OBREROS.map((c) => ({
    codigo: c.codigo,
    nombre: c.nombre,
    grupo: 'obra' as GrupoCargo,
    familia: FAMILIA_POR_CODIGO[c.codigo] ?? ('ayudante' as FamiliaTest),
    nivel: c.nivel,
    tabulador: true,
  })),
  ...CARGOS_NO_TABULADOR.map((c) => ({ ...c, nivel: null, tabulador: false })),
];

export function cargoPostulacionPorCodigo(codigo: string | null | undefined): CargoPostulacion | null {
  const cod = String(codigo ?? '').trim().replace(',', '.').toUpperCase();
  if (!cod) return null;
  const hit = CARGOS_POSTULACION.find((c) => c.codigo.toUpperCase() === cod);
  if (hit) return hit;
  const of = cargoOficialPorCodigo(cod);
  return of ? CARGOS_POSTULACION.find((c) => c.codigo === of.codigo) ?? null : null;
}

export function nombreFamilia(f: string): string {
  return FAMILIAS_TEST.find((x) => x.familia === f)?.nombre ?? f;
}

export function esFamiliaTest(f: unknown): f is FamiliaTest {
  return FAMILIAS_TEST.some((x) => x.familia === f);
}
