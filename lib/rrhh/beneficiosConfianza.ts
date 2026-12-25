/**
 * Beneficios adicionales de obreros de confianza.
 * Por trabajador, con valores por defecto por entidad (el del trabajador prevalece campo a campo).
 * Sin valores por defecto conocidos: todo queda vacío hasta que RRHH lo configure.
 */

export type Moneda = 'VES' | 'USD';
export type MontoBeneficio = { monto: number | null; moneda: Moneda; salarial: boolean };
export type LineaBeneficio = { concepto: string; monto: number; moneda: Moneda; salarial: boolean };

export type Beneficios = {
  bono_fijo_semanal?: MontoBeneficio;
  porcentaje_tabulador?: { porcentaje: number | null; salarial: boolean };
  cestaticket_adicional?: MontoBeneficio;
  lineas?: LineaBeneficio[];
};

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10000) / 10000 : null;
};
const moneda = (v: unknown): Moneda => (String(v ?? '').toUpperCase() === 'USD' ? 'USD' : 'VES');
const obj = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

export function normalizarBeneficios(v: unknown): Beneficios {
  const b = obj(v);
  if (!b) return {};
  const out: Beneficios = {};
  const monto = (x: unknown): MontoBeneficio | undefined => {
    const o = obj(x);
    if (!o) return undefined;
    return { monto: num(o.monto), moneda: moneda(o.moneda), salarial: o.salarial === true };
  };
  const bf = monto(b.bono_fijo_semanal);
  if (bf) out.bono_fijo_semanal = bf;
  const ce = monto(b.cestaticket_adicional);
  if (ce) out.cestaticket_adicional = ce;
  const pt = obj(b.porcentaje_tabulador);
  if (pt) out.porcentaje_tabulador = { porcentaje: num(pt.porcentaje), salarial: pt.salarial !== false };
  if (Array.isArray(b.lineas)) {
    out.lineas = (b.lineas as unknown[])
      .slice(0, 20)
      .map((x) => obj(x))
      .filter((x): x is Record<string, unknown> => !!x)
      .map((x) => ({
        concepto: String(x.concepto ?? '').trim().slice(0, 120),
        monto: num(x.monto) ?? 0,
        moneda: moneda(x.moneda),
        salarial: x.salarial === true,
      }))
      .filter((x) => x.concepto || x.monto > 0);
  }
  return out;
}

/** Combina: lo definido en el trabajador (monto no nulo) prevalece; si no, el de la entidad. */
export function combinarBeneficios(entidad: Beneficios, trabajador: Beneficios): Beneficios {
  const pick = <T extends { monto?: number | null; porcentaje?: number | null }>(t: T | undefined, e: T | undefined): T | undefined => {
    if (t && ((t.monto ?? null) != null || (t.porcentaje ?? null) != null)) return t;
    return e ?? t;
  };
  return {
    bono_fijo_semanal: pick(trabajador.bono_fijo_semanal, entidad.bono_fijo_semanal),
    porcentaje_tabulador: pick(trabajador.porcentaje_tabulador, entidad.porcentaje_tabulador),
    cestaticket_adicional: pick(trabajador.cestaticket_adicional, entidad.cestaticket_adicional),
    lineas: trabajador.lineas && trabajador.lineas.length ? trabajador.lineas : entidad.lineas ?? [],
  };
}

export type LineaCalculada = { codigo: string; concepto: string; ves: number; usd: number; salarial: boolean };

/** Convierte los beneficios a líneas semanales en Bs y USD con la tasa BCV. */
export function calcularBeneficios(b: Beneficios, salarioTabuladorSemanalVes: number, tasaBcv: number): {
  lineas: LineaCalculada[];
  salarialVes: number;
  noSalarialVes: number;
} {
  const tasa = tasaBcv > 0 ? tasaBcv : 0;
  const conv = (monto: number, m: Moneda) => (m === 'USD' ? { usd: monto, ves: monto * tasa } : { ves: monto, usd: tasa ? monto / tasa : 0 });
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const lineas: LineaCalculada[] = [];
  const add = (codigo: string, concepto: string, monto: number | null | undefined, m: Moneda, salarial: boolean) => {
    if (!monto || monto <= 0) return;
    const c = conv(monto, m);
    lineas.push({ codigo, concepto, ves: r2(c.ves), usd: r2(c.usd), salarial });
  };
  add('BEN_BONO', 'Beneficio: bono fijo semanal', b.bono_fijo_semanal?.monto, b.bono_fijo_semanal?.moneda ?? 'VES', !!b.bono_fijo_semanal?.salarial);
  const pct = b.porcentaje_tabulador?.porcentaje;
  if (pct && pct > 0 && salarioTabuladorSemanalVes > 0) {
    const ves = (salarioTabuladorSemanalVes * pct) / 100;
    lineas.push({ codigo: 'BEN_PCT', concepto: 'Beneficio: ' + pct + ' % sobre salario tabulador', ves: r2(ves), usd: r2(tasa ? ves / tasa : 0), salarial: b.porcentaje_tabulador?.salarial !== false });
  }
  add('BEN_CESTA', 'Beneficio: cestaticket adicional', b.cestaticket_adicional?.monto, b.cestaticket_adicional?.moneda ?? 'VES', !!b.cestaticket_adicional?.salarial);
  for (const l of b.lineas ?? []) add('BEN_LINEA', 'Beneficio: ' + (l.concepto || 'otro'), l.monto, l.moneda, l.salarial);
  const salarialVes = r2(lineas.filter((l) => l.salarial).reduce((a, l) => a + l.ves, 0));
  const noSalarialVes = r2(lineas.filter((l) => !l.salarial).reduce((a, l) => a + l.ves, 0));
  return { lineas, salarialVes, noSalarialVes };
}

// ── Catálogo de beneficios por entidad (apartado «Beneficios obrero de confianza») ──

export type TipoBeneficio = 'monto_fijo' | 'porcentaje_salario' | 'dias_adicionales';
export type FrecuenciaBeneficio = 'semanal' | 'mensual' | 'anual' | 'unica';

export type BeneficioCatalogo = {
  id: string;
  entidad_id: string;
  empleado_id: string | null;
  reemplaza_id: string | null;
  nombre: string;
  tipo: TipoBeneficio;
  valor: number;
  moneda: Moneda;
  frecuencia: FrecuenciaBeneficio;
  salarial: boolean;
  vigencia_desde: string | null;
  vigencia_hasta: string | null;
  activo: boolean;
  notas?: string | null;
};

export const ETIQUETA_TIPO: Record<TipoBeneficio, string> = {
  monto_fijo: 'Monto fijo',
  porcentaje_salario: '% del salario',
  dias_adicionales: 'Días adicionales',
};
export const ETIQUETA_FRECUENCIA: Record<FrecuenciaBeneficio, string> = {
  semanal: 'Semanal',
  mensual: 'Mensual',
  anual: 'Anual',
  unica: 'Única',
};

const TIPOS: TipoBeneficio[] = ['monto_fijo', 'porcentaje_salario', 'dias_adicionales'];
const FRECUENCIAS: FrecuenciaBeneficio[] = ['semanal', 'mensual', 'anual', 'unica'];
const fechaIso = (v: unknown): string | null => {
  const s = String(v ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

export function normalizarBeneficioCatalogo(v: unknown): Omit<BeneficioCatalogo, 'id' | 'entidad_id'> & { error: string | null } {
  const o = obj(v) ?? {};
  const nombre = String(o.nombre ?? '').trim().slice(0, 120);
  const tipo = TIPOS.includes(o.tipo as TipoBeneficio) ? (o.tipo as TipoBeneficio) : 'monto_fijo';
  const frecuencia = FRECUENCIAS.includes(o.frecuencia as FrecuenciaBeneficio) ? (o.frecuencia as FrecuenciaBeneficio) : 'semanal';
  const valorNum = typeof o.valor === 'number' ? o.valor : Number(String(o.valor ?? '').replace(',', '.'));
  const valor = Number.isFinite(valorNum) ? Math.round(valorNum * 10000) / 10000 : NaN;
  const desde = fechaIso(o.vigencia_desde);
  const hasta = fechaIso(o.vigencia_hasta);
  let error: string | null = null;
  if (!nombre) error = 'Escribe el nombre del beneficio.';
  else if (!Number.isFinite(valor) || valor < 0) error = 'El valor debe ser un número mayor o igual a 0.';
  else if (tipo === 'porcentaje_salario' && valor > 1000) error = 'El porcentaje no puede ser mayor a 1000 %.';
  else if (desde && hasta && hasta < desde) error = 'La vigencia «hasta» no puede ser anterior a «desde».';
  else if (frecuencia === 'unica' && !desde) error = 'Un beneficio de frecuencia única necesita la fecha «vigencia desde».';
  return {
    empleado_id: typeof o.empleado_id === 'string' && o.empleado_id ? o.empleado_id : null,
    reemplaza_id: typeof o.reemplaza_id === 'string' && o.reemplaza_id ? o.reemplaza_id : null,
    nombre,
    tipo,
    valor: Number.isFinite(valor) ? valor : 0,
    moneda: moneda(o.moneda),
    frecuencia,
    salarial: o.salarial === true,
    vigencia_desde: desde,
    vigencia_hasta: hasta,
    activo: o.activo !== false,
    notas: o.notas == null ? null : String(o.notas).slice(0, 300),
    error,
  };
}

function sumarDiasIso(iso: string, dias: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Lunes y domingo de la semana que contiene la fecha. */
export function semanaDe(fecha: string): { lunes: string; domingo: string } {
  const d = new Date(fecha.slice(0, 10) + 'T00:00:00Z');
  const dow = (d.getUTCDay() + 6) % 7;
  const lunes = sumarDiasIso(fecha.slice(0, 10), -dow);
  return { lunes, domingo: sumarDiasIso(lunes, 6) };
}

/** ¿El beneficio está vigente en algún día de la semana de la nómina? */
export function vigenteEnSemana(b: Pick<BeneficioCatalogo, 'vigencia_desde' | 'vigencia_hasta' | 'frecuencia'>, fecha: string): boolean {
  const { lunes, domingo } = semanaDe(fecha);
  if (b.frecuencia === 'unica') {
    const f = b.vigencia_desde;
    return !!f && f >= lunes && f <= domingo;
  }
  if (b.vigencia_desde && b.vigencia_desde > domingo) return false;
  if (b.vigencia_hasta && b.vigencia_hasta < lunes) return false;
  return true;
}

/**
 * Beneficios que aplican a un trabajador: los de la entidad, sustituidos por su excepción
 * si la tiene (una excepción desactivada quita el beneficio a ese trabajador), más los
 * beneficios propios del trabajador.
 */
export function beneficiosAplicables(
  catalogo: BeneficioCatalogo[],
  entidadId: string | null,
  empleadoId: string,
  fecha: string,
): Array<BeneficioCatalogo & { origen: 'entidad' | 'excepcion' | 'trabajador' }> {
  const out: Array<BeneficioCatalogo & { origen: 'entidad' | 'excepcion' | 'trabajador' }> = [];
  const delTrabajador = catalogo.filter((b) => b.empleado_id === empleadoId);
  for (const b of catalogo) {
    if (b.empleado_id || !entidadId || b.entidad_id !== entidadId) continue;
    const exc = delTrabajador.find((x) => x.reemplaza_id === b.id);
    if (exc && !exc.activo) continue; // excepción desactivada: el trabajador no recibe ese beneficio
    if (exc && vigenteEnSemana(exc, fecha)) {
      out.push({ ...exc, origen: 'excepcion' });
      continue;
    }
    // Sin excepción vigente esta semana: se usa el beneficio de la entidad.
    if (b.activo && vigenteEnSemana(b, fecha)) out.push({ ...b, origen: 'entidad' });
  }
  for (const b of delTrabajador) {
    if (b.reemplaza_id) continue;
    if (b.activo && vigenteEnSemana(b, fecha)) out.push({ ...b, origen: 'trabajador' });
  }
  return out;
}

export type LineaCatalogo = LineaCalculada & { origen: string; tipo: TipoBeneficio; dias: number | null };

/**
 * Lleva cada beneficio a su monto de la semana:
 * semanal = valor; mensual = valor × 12 / 52; anual = valor / 52; única = valor completo en su semana.
 * % del salario: porcentaje sobre el salario semanal del tabulador (prorrateado igual si es mensual o anual).
 * Días adicionales: días × salario diario del tabulador (prorrateado igual).
 */
export function calcularBeneficiosCatalogo(
  lista: Array<BeneficioCatalogo & { origen?: string }>,
  salarioSemanalTabuladorVes: number,
  salarioDiarioTabuladorVes: number,
  tasaBcv: number,
): { lineas: LineaCatalogo[]; salarialVes: number; noSalarialVes: number } {
  const tasa = tasaBcv > 0 ? tasaBcv : 0;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const factor = (f: FrecuenciaBeneficio) => (f === 'mensual' ? 12 / 52 : f === 'anual' ? 1 / 52 : 1);
  const lineas: LineaCatalogo[] = [];
  for (const b of lista) {
    const k = factor(b.frecuencia);
    let ves = 0;
    let dias: number | null = null;
    let detalle = '';
    if (b.tipo === 'porcentaje_salario') {
      ves = (salarioSemanalTabuladorVes * b.valor) / 100 * k;
      detalle = b.valor + ' % del salario';
    } else if (b.tipo === 'dias_adicionales') {
      dias = Math.round(b.valor * k * 1000) / 1000;
      ves = b.valor * salarioDiarioTabuladorVes * k;
      detalle = b.valor + ' día' + (b.valor === 1 ? '' : 's');
    } else {
      const monto = b.valor * k;
      ves = b.moneda === 'USD' ? monto * tasa : monto;
      detalle = b.valor + ' ' + b.moneda;
    }
    if (!(ves > 0) && !(dias && dias > 0)) continue;
    const sufijo = b.frecuencia === 'semanal' || b.frecuencia === 'unica' ? '' : ' (' + ETIQUETA_FRECUENCIA[b.frecuencia].toLowerCase() + ', parte semanal)';
    lineas.push({
      codigo: 'BEN_CAT',
      concepto: b.nombre + ': ' + detalle + sufijo,
      ves: r2(ves),
      usd: r2(tasa ? ves / tasa : 0),
      salarial: b.salarial,
      origen: b.origen ?? 'entidad',
      tipo: b.tipo,
      dias,
    });
  }
  return {
    lineas,
    salarialVes: r2(lineas.filter((l) => l.salarial).reduce((a, l) => a + l.ves, 0)),
    noSalarialVes: r2(lineas.filter((l) => !l.salarial).reduce((a, l) => a + l.ves, 0)),
  };
}
