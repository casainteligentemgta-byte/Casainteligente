import type { CategoriaContratoObra, DatosTrabajadorContrato, SexoContrato } from '@/lib/contratos-obra/tipos';
import { cargoPorCodigo, tipoVacantePorNivel } from '@/lib/constants/cargosObreros';
import { normalizarCedula, resolverOficio } from '@/lib/rrhh/cargaMasivaObreros';

function str(row: Record<string, unknown>, k: string): string {
  return String(row[k] ?? '').trim();
}

function sexoDe(row: Record<string, unknown>): SexoContrato | '' {
  const s = str(row, 'sexo').toUpperCase();
  if (s === 'M' || s === 'MASCULINO' || s === 'HOMBRE') return 'M';
  if (s === 'F' || s === 'FEMENINO' || s === 'MUJER') return 'F';
  return '';
}

export function categoriaDesdeCargo(
  cargoCodigo: string | null | undefined,
  cargoNivel: number | null | undefined,
  categoriaExplicit?: string | null,
): CategoriaContratoObra {
  const exp = String(categoriaExplicit ?? '').trim().toUpperCase();
  if (exp === 'CALIFICADO' || exp === 'AYUDANTE') return exp;
  const cargo = cargoCodigo ? cargoPorCodigo(cargoCodigo) : null;
  const nivel = cargo?.nivel ?? cargoNivel ?? 0;
  if (nivel >= 1 && nivel <= 4) return 'AYUDANTE';
  if (tipoVacantePorNivel(nivel) === 'obrero_basico') return 'AYUDANTE';
  return 'CALIFICADO';
}

export function mapEmpleadoATrabajadorContrato(
  row: Record<string, unknown>,
  opts?: { categoria?: CategoriaContratoObra | null; fechaInicio?: string | null },
): DatosTrabajadorContrato {
  const nombre =
    str(row, 'primer_nombre') ||
    str(row, 'nombres') ||
    str(row, 'nombre_completo').split(/\s+/)[0] ||
    '';
  const apellido =
    [str(row, 'primer_apellido'), str(row, 'segundo_apellido')].filter(Boolean).join(' ') ||
    str(row, 'nombre_completo').split(/\s+/).slice(1).join(' ');
  const cedula = normalizarCedula(str(row, 'cedula') || str(row, 'documento')) || str(row, 'cedula');
  const oficioRaw = str(row, 'cargo_codigo') || str(row, 'cargo_nombre') || str(row, 'cargo') || str(row, 'rol_buscado');
  const cargo = resolverOficio(oficioRaw) ?? (str(row, 'cargo_codigo') ? cargoPorCodigo(str(row, 'cargo_codigo')) : null);
  const categoria = categoriaDesdeCargo(
    cargo?.codigo ?? (str(row, 'cargo_codigo') || null),
    cargo?.nivel ?? (typeof row.cargo_nivel === 'number' ? row.cargo_nivel : null),
    opts?.categoria,
  );
  const fecha = (opts?.fechaInicio ?? '').trim() || new Date().toISOString().slice(0, 10);

  return {
    nombre,
    apellido,
    cedula,
    whatsapp: str(row, 'celular') || str(row, 'telefono'),
    email: str(row, 'email'),
    nacionalidad: str(row, 'nacionalidad') || 'Venezolana',
    sexo: sexoDe(row),
    estadoCivil: str(row, 'estado_civil'),
    domicilio: str(row, 'domicilio_declarado') || str(row, 'direccion_habitacion') || '',
    oficio: cargo?.nombre ?? (str(row, 'cargo_nombre') || oficioRaw),
    tabuladorNumero: cargo?.codigo ?? str(row, 'cargo_codigo'),
    tabuladorNivel: String(cargo?.nivel ?? row.cargo_nivel ?? ''),
    categoria,
    tareasOficio: '',
    conocimientosTecnicos: '',
    fechaInicio: fecha,
    trabajoAntesMismoOficio: null,
    salarioBasicoDiarioBs: null,
  };
}
