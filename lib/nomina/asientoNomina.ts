/**
 * Asiento contable de la nómina.
 *
 * Debe: sueldos y salarios (incluye recargos y complementos salariales), cestaticket y complementos no salariales,
 *       aportes patronales (IVSS, RPE, FAOV, INCES, pensiones, LOPCYMAT) y provisiones si se calculan.
 * Haber: nómina por pagar (neto), retenciones por pagar (IVSS, RPE, FAOV, ISLR y adelantos descontados),
 *        aportes patronales por pagar y provisiones por pagar.
 * Los adelantos descontados se acreditan a nómina por pagar solo si no hay cuenta propia: se suman a nómina por pagar
 * como menor pago, de modo que el asiento cuadre.
 */
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';

export type ClaveCuenta =
  | 'sueldos_salarios'
  | 'cestaticket'
  | 'gasto_ivss'
  | 'gasto_rpe'
  | 'gasto_faov'
  | 'gasto_inces'
  | 'gasto_pensiones'
  | 'gasto_lopcymat'
  | 'gasto_prestaciones'
  | 'gasto_utilidades'
  | 'gasto_vacaciones'
  | 'nomina_por_pagar'
  | 'retencion_ivss'
  | 'retencion_rpe'
  | 'retencion_faov'
  | 'retencion_islr'
  | 'aportes_patronales_por_pagar'
  | 'provision_prestaciones'
  | 'provision_utilidades'
  | 'provision_vacaciones'
  | 'aportes_patronales_gasto'
  | 'retenciones_por_pagar'
  | 'ivss_por_pagar'
  | 'paro_forzoso_por_pagar'
  | 'faov_por_pagar'
  | 'inces_por_pagar'
  | 'pensiones_por_pagar'
  | 'lopcymat_por_pagar'
  | 'bancos';

export type CuentaNomina = { clave: ClaveCuenta; codigo: string; nombre: string; lado: 'debe' | 'haber' };

export const PLAN_CUENTAS_NOMINA_DEFECTO: CuentaNomina[] = [
  { clave: 'sueldos_salarios', codigo: '6.5.01', nombre: 'Sueldos y salarios', lado: 'debe' },
  { clave: 'cestaticket', codigo: '6.5.02', nombre: 'Bonificaciones (cestaticket y complementos)', lado: 'debe' },
  { clave: 'aportes_patronales_gasto', codigo: '6.5.03', nombre: 'Aportes patronales', lado: 'debe' },
  { clave: 'gasto_ivss', codigo: '6.5.03', nombre: 'Aporte patronal IVSS', lado: 'debe' },
  { clave: 'gasto_rpe', codigo: '6.5.03', nombre: 'Aporte patronal paro forzoso', lado: 'debe' },
  { clave: 'gasto_faov', codigo: '6.5.03', nombre: 'Aporte patronal FAOV', lado: 'debe' },
  { clave: 'gasto_inces', codigo: '6.5.03', nombre: 'Aporte patronal INCES', lado: 'debe' },
  { clave: 'gasto_pensiones', codigo: '6.5.03', nombre: 'Contribución especial de pensiones', lado: 'debe' },
  { clave: 'gasto_lopcymat', codigo: '6.5.03', nombre: 'Cotización LOPCYMAT', lado: 'debe' },
  { clave: 'gasto_prestaciones', codigo: '6.5.04', nombre: 'Gasto provisión prestaciones sociales', lado: 'debe' },
  { clave: 'gasto_utilidades', codigo: '6.5.05', nombre: 'Gasto provisión utilidades', lado: 'debe' },
  { clave: 'gasto_vacaciones', codigo: '6.5.06', nombre: 'Gasto provisión vacaciones y bono vacacional', lado: 'debe' },
  { clave: 'nomina_por_pagar', codigo: '2.4.01', nombre: 'Nómina por pagar', lado: 'haber' },
  { clave: 'retenciones_por_pagar', codigo: '2.4.02', nombre: 'Retenciones por pagar', lado: 'haber' },
  { clave: 'retencion_ivss', codigo: '2.4.02', nombre: 'Retenciones IVSS por pagar', lado: 'haber' },
  { clave: 'retencion_rpe', codigo: '2.4.02', nombre: 'Retenciones paro forzoso por pagar', lado: 'haber' },
  { clave: 'retencion_faov', codigo: '2.4.02', nombre: 'Retenciones FAOV por pagar', lado: 'haber' },
  { clave: 'retencion_islr', codigo: '2.4.02', nombre: 'Retenciones ISLR por pagar', lado: 'haber' },
  { clave: 'ivss_por_pagar', codigo: '2.4.03', nombre: 'IVSS por pagar', lado: 'haber' },
  { clave: 'paro_forzoso_por_pagar', codigo: '2.4.04', nombre: 'Paro forzoso por pagar', lado: 'haber' },
  { clave: 'faov_por_pagar', codigo: '2.4.05', nombre: 'FAOV por pagar', lado: 'haber' },
  { clave: 'inces_por_pagar', codigo: '2.4.06', nombre: 'INCES por pagar', lado: 'haber' },
  { clave: 'pensiones_por_pagar', codigo: '2.4.07', nombre: 'Aporte de pensiones por pagar', lado: 'haber' },
  { clave: 'lopcymat_por_pagar', codigo: '2.4.08', nombre: 'LOPCYMAT por pagar', lado: 'haber' },
  { clave: 'aportes_patronales_por_pagar', codigo: '2.4.06', nombre: 'Aportes patronales por pagar', lado: 'haber' },
  { clave: 'provision_prestaciones', codigo: '2.4.09', nombre: 'Provisión prestaciones sociales', lado: 'haber' },
  { clave: 'provision_utilidades', codigo: '2.4.10', nombre: 'Provisión utilidades', lado: 'haber' },
  { clave: 'provision_vacaciones', codigo: '2.4.11', nombre: 'Provisión vacaciones y bono vacacional', lado: 'haber' },
  { clave: 'bancos', codigo: '1.1.02', nombre: 'Bancos nacionales', lado: 'haber' },
];

export function esClaveCuenta(v: unknown): v is ClaveCuenta {
  return PLAN_CUENTAS_NOMINA_DEFECTO.some((c) => c.clave === v);
}

/** Plan de cuentas efectivo: defaults + lo configurado por la entidad. */
export function planCuentasEfectivo(filas: Array<{ clave: unknown; codigo: unknown; nombre: unknown }>): CuentaNomina[] {
  const porClave = new Map(filas.filter((f) => esClaveCuenta(f.clave)).map((f) => [String(f.clave), f]));
  return PLAN_CUENTAS_NOMINA_DEFECTO.map((d) => {
    const f = porClave.get(d.clave);
    if (!f) return { ...d };
    const codigo = String(f.codigo ?? '').trim() || d.codigo;
    const nombre = String(f.nombre ?? '').trim() || d.nombre;
    return { ...d, codigo, nombre };
  });
}

export type TotalesAsiento = {
  sueldosSalariosVes: number;
  cestaticketVes: number;
  patronalIvssVes: number;
  patronalRpeVes: number;
  patronalFaovVes: number;
  patronalIncesVes: number;
  patronalPensionesVes: number;
  patronalLopcymatVes: number;
  retencionIvssVes: number;
  retencionRpeVes: number;
  retencionFaovVes: number;
  retencionIslrVes: number;
  adelantosVes: number;
  netoVes: number;
  provisionPrestacionesVes?: number;
  provisionUtilidadesVes?: number;
  provisionVacacionesVes?: number;
};

export type LineaAsiento = {
  clave: ClaveCuenta;
  cuenta: string;
  nombre: string;
  descripcion: string;
  debe: number;
  haber: number;
};

export type AsientoNomina = {
  lineas: LineaAsiento[];
  totalDebe: number;
  totalHaber: number;
  cuadra: boolean;
  /** Diferencia debe − haber antes del ajuste de redondeo. */
  diferencia: number;
};

export function totalesAsientoVacios(): TotalesAsiento {
  return {
    sueldosSalariosVes: 0,
    cestaticketVes: 0,
    patronalIvssVes: 0,
    patronalRpeVes: 0,
    patronalFaovVes: 0,
    patronalIncesVes: 0,
    patronalPensionesVes: 0,
    patronalLopcymatVes: 0,
    retencionIvssVes: 0,
    retencionRpeVes: 0,
    retencionFaovVes: 0,
    retencionIslrVes: 0,
    adelantosVes: 0,
    netoVes: 0,
  };
}

export function construirAsientoNomina(t: TotalesAsiento, plan: CuentaNomina[] = PLAN_CUENTAS_NOMINA_DEFECTO): AsientoNomina {
  const cuenta = (k: ClaveCuenta) => plan.find((c) => c.clave === k) ?? PLAN_CUENTAS_NOMINA_DEFECTO.find((c) => c.clave === k)!;
  const lineas: LineaAsiento[] = [];
  const add = (k: ClaveCuenta, monto: number | undefined, lado: 'debe' | 'haber', descripcion?: string) => {
    const m = roundHalfUp2(Number(monto) || 0);
    if (m === 0) return;
    const c = cuenta(k);
    lineas.push({
      clave: k,
      cuenta: c.codigo,
      nombre: c.nombre,
      descripcion: descripcion ?? c.nombre,
      debe: lado === 'debe' ? m : 0,
      haber: lado === 'haber' ? m : 0,
    });
  };
  add('sueldos_salarios', t.sueldosSalariosVes, 'debe');
  add('cestaticket', t.cestaticketVes, 'debe');
  const aportes =
    t.patronalIvssVes + t.patronalRpeVes + t.patronalFaovVes + t.patronalIncesVes + t.patronalPensionesVes + t.patronalLopcymatVes;
  add('aportes_patronales_gasto', aportes, 'debe');
  add('gasto_prestaciones', t.provisionPrestacionesVes, 'debe');
  add('gasto_utilidades', t.provisionUtilidadesVes, 'debe');
  add('gasto_vacaciones', t.provisionVacacionesVes, 'debe');

  // Retenciones al trabajador (IVSS, paro forzoso, FAOV, ISLR) en una sola cuenta.
  const retenciones = t.retencionIvssVes + t.retencionRpeVes + t.retencionFaovVes + t.retencionIslrVes;
  add('retenciones_por_pagar', retenciones, 'haber');
  // Pasivos con cada ente por el aporte patronal (la retención del trabajador va en retenciones por pagar).
  add('ivss_por_pagar', t.patronalIvssVes, 'haber');
  add('paro_forzoso_por_pagar', t.patronalRpeVes, 'haber');
  add('faov_por_pagar', t.patronalFaovVes, 'haber');
  add('inces_por_pagar', t.patronalIncesVes, 'haber');
  add('pensiones_por_pagar', t.patronalPensionesVes, 'haber');
  add('lopcymat_por_pagar', t.patronalLopcymatVes, 'haber');
  add('provision_prestaciones', t.provisionPrestacionesVes, 'haber');
  add('provision_utilidades', t.provisionUtilidadesVes, 'haber');
  add('provision_vacaciones', t.provisionVacacionesVes, 'haber');
  // Adelantos descontados: reducen lo que se paga; se acreditan junto con la nómina por pagar.
  add(
    'nomina_por_pagar',
    roundHalfUp2(t.netoVes + t.adelantosVes),
    'haber',
    t.adelantosVes > 0 ? 'Nómina por pagar (incluye adelantos descontados)' : undefined,
  );

  let totalDebe = roundHalfUp2(lineas.reduce((a, l) => a + l.debe, 0));
  let totalHaber = roundHalfUp2(lineas.reduce((a, l) => a + l.haber, 0));
  const diferencia = roundHalfUp2(totalDebe - totalHaber);
  // Diferencias de céntimos por redondeo: se ajustan en nómina por pagar.
  if (diferencia !== 0 && Math.abs(diferencia) <= 1) {
    const np = lineas.find((l) => l.clave === 'nomina_por_pagar');
    if (np) {
      np.haber = roundHalfUp2(np.haber + diferencia);
      totalHaber = roundHalfUp2(totalHaber + diferencia);
    }
  }
  return { lineas, totalDebe, totalHaber, cuadra: totalDebe === totalHaber, diferencia };
}

type Snap = Record<string, unknown>;
const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/** Acumula un ítem de nómina de obra (snapshot = ResultadoNominaCompleta). */
export function acumularItemObra(t: TotalesAsiento, item: { snapshot?: unknown; total_ves?: unknown; salario_basico_ves?: unknown; cesta_ves?: unknown; complemento_ves?: unknown }): TotalesAsiento {
  const s = (item.snapshot ?? {}) as Snap;
  const ded = (s.deducciones ?? {}) as Snap;
  const pat = (ded.aportesPatronales ?? {}) as Snap;
  const rec = (s.recargos ?? {}) as Snap;
  if (s.deducciones) {
    t.sueldosSalariosVes += n(s.asignacionesSalarialesVes ?? n(s.salarioBasicoVes) + n(rec.totalVes));
    t.cestaticketVes += n(s.asignacionesNoSalarialesVes ?? n(s.cestaVesDelDia) + n(s.complementoVes));
    t.netoVes += n(s.netoVes);
  } else {
    // Ítems antiguos sin cálculo completo: salario básico + cesta + complemento, sin deducciones guardadas.
    t.sueldosSalariosVes += n(item.salario_basico_ves);
    t.cestaticketVes += n(item.cesta_ves) + n(item.complemento_ves);
    t.netoVes += n(item.total_ves);
  }
  t.patronalIvssVes += n(pat.ivssVes);
  t.patronalRpeVes += n(pat.rpeVes);
  t.patronalFaovVes += n(pat.faovVes);
  t.patronalIncesVes += n(pat.incesVes);
  t.patronalPensionesVes += n(pat.pensionesVes);
  t.patronalLopcymatVes += n(pat.lopcymatVes);
  t.retencionIvssVes += n(ded.ivssVes);
  t.retencionRpeVes += n(ded.rpeVes);
  t.retencionFaovVes += n(ded.faovVes);
  t.retencionIslrVes += n(ded.islrVes);
  t.adelantosVes += n(ded.adelantosVes);
  t.provisionPrestacionesVes = (t.provisionPrestacionesVes ?? 0) + n(s.montoGarantiaPrestacionesVes);
  return t;
}

/** Acumula un ítem de nómina de oficina (snapshot = fila con calculo). */
export function acumularItemOficina(
  t: TotalesAsiento,
  item: { snapshot?: unknown; salario_periodo_ves?: unknown; cestaticket_ves?: unknown; complemento_ves?: unknown; neto_ves?: unknown },
): TotalesAsiento {
  const f = (item.snapshot ?? {}) as Snap;
  const c = (f.calculo ?? null) as Snap | null;
  const ded = ((c?.deducciones ?? {}) as Snap) || {};
  const pat = (ded.aportesPatronales ?? {}) as Snap;
  t.sueldosSalariosVes += c ? n(c.salarioPeriodoVes) : n(item.salario_periodo_ves);
  t.cestaticketVes += c ? n(c.cestaticketVes) + n(c.complementoGarantiaVes) : n(item.cestaticket_ves) + n(item.complemento_ves);
  t.netoVes += c ? n(c.netoVes) : n(item.neto_ves);
  t.patronalIvssVes += n(pat.ivssVes);
  t.patronalRpeVes += n(pat.rpeVes);
  t.patronalFaovVes += n(pat.faovVes);
  t.patronalIncesVes += n(pat.incesVes);
  t.patronalPensionesVes += n(pat.pensionesVes);
  t.patronalLopcymatVes += n(pat.lopcymatVes);
  t.retencionIvssVes += n(ded.ivssVes);
  t.retencionRpeVes += n(ded.rpeVes);
  t.retencionFaovVes += n(ded.faovVes);
  t.retencionIslrVes += n(ded.islrVes);
  t.adelantosVes += n(ded.adelantosVes);
  return t;
}

export function redondearTotales(t: TotalesAsiento): TotalesAsiento {
  const out = { ...t } as Record<string, number>;
  for (const k of Object.keys(out)) out[k] = roundHalfUp2(out[k] ?? 0);
  return out as TotalesAsiento;
}

/** Asiento del pago de la nómina: Debe nómina por pagar, Haber bancos. */
export function construirAsientoPagoNomina(montoVes: number, plan: CuentaNomina[] = PLAN_CUENTAS_NOMINA_DEFECTO): AsientoNomina {
  const cuenta = (k: ClaveCuenta) => plan.find((c) => c.clave === k) ?? PLAN_CUENTAS_NOMINA_DEFECTO.find((c) => c.clave === k)!;
  const m = roundHalfUp2(Math.max(0, Number(montoVes) || 0));
  const np = cuenta('nomina_por_pagar');
  const b = cuenta('bancos');
  const lineas: LineaAsiento[] = [
    { clave: 'nomina_por_pagar', cuenta: np.codigo, nombre: np.nombre, descripcion: 'Pago de nómina', debe: m, haber: 0 },
    { clave: 'bancos', cuenta: b.codigo, nombre: b.nombre, descripcion: 'Pago de nómina', debe: 0, haber: m },
  ];
  return { lineas, totalDebe: m, totalHaber: m, cuadra: true, diferencia: 0 };
}
