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
