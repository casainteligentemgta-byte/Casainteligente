import test from 'node:test';
import assert from 'node:assert/strict';
import { construirAsientoNomina, construirAsientoPagoNomina, totalesAsientoVacios } from '@/lib/nomina/asientoNomina';
import { calcularPorcentajeAri } from '@/lib/nomina/islr';
import { calcularPaquete, calcularConvencion, CONFIG_LIQUIDACION_2026 } from '@/lib/nomina/liquidacionEtapa5';
import { codigoConceptoLinea, validarConceptoPropio } from '@/lib/nomina/conceptosNomina';

test('asiento de aprobación cuadra con los totales del ejemplo de referencia', () => {
  const t = totalesAsientoVacios();
  t.sueldosSalariosVes = 94604.17;
  t.cestaticketVes = 33345.44;
  t.patronalIvssVes = 54;
  t.patronalRpeVes = 24;
  t.patronalFaovVes = 2004.01;
  t.patronalIncesVes = 1773.33;
  t.patronalPensionesVes = 77198.4;
  t.retencionIvssVes = 3027.02;
  t.netoVes = 124922.59;
  const a = construirAsientoNomina(t);
  assert.equal(a.cuadra, true);
  assert.equal(a.totalDebe, 209003.35);
  assert.equal(a.totalHaber, 209003.35);
  const debe = (c: string) => a.lineas.filter((l) => l.cuenta === c).reduce((s, l) => s + l.debe, 0);
  const haber = (c: string) => a.lineas.filter((l) => l.cuenta === c).reduce((s, l) => s + l.haber, 0);
  assert.equal(debe('6.5.01'), 94604.17);
  assert.equal(debe('6.5.02'), 33345.44);
  assert.equal(debe('6.5.03'), 81053.74);
  assert.equal(haber('2.4.02'), 3027.02);
  assert.equal(haber('2.4.03'), 54);
  assert.equal(haber('2.4.04'), 24);
  assert.equal(haber('2.4.05'), 2004.01);
  assert.equal(haber('2.4.06'), 1773.33);
  assert.equal(haber('2.4.07'), 77198.4);
  assert.equal(haber('2.4.01'), 124922.59);
});

test('asiento de pago: debe nómina por pagar, haber bancos', () => {
  const a = construirAsientoPagoNomina(124922.59);
  assert.equal(a.cuadra, true);
  assert.equal(a.lineas.find((l) => l.cuenta === '2.4.01')?.debe, 124922.59);
  assert.equal(a.lineas.find((l) => l.cuenta === '1.1.02')?.haber, 124922.59);
});

test('ISLR: sin unidad tributaria no hay porcentaje calculado', () => {
  const r = calcularPorcentajeAri(
    { remuneracion_anual_estimada_ves: 1000000, tipo_desgravamen: 'unica', desgravamen_detallado_ves: null, cargas_familiares: 0 },
    { vigente_desde: '2026-01-01', unidad_tributaria_ves: null, deduccion_unica_ut: 774, rebaja_personal_ut: 10, rebaja_carga_familiar_ut: 10, minimo_estimado_ut: 1000, tarifa: [] },
  );
  assert.equal(r.ok, false);
});

test('paquete: una semana por mes completo y el mes incompleto no se paga sin prorrateo', () => {
  const base = {
    modalidad: 'paquete' as const,
    fechaInicio: '2026-01-01',
    fechaFin: '2026-08-13',
    salarioDiarioUsd: 10,
    tasaBcv: 100,
    prorrateoUltimoMes: false,
    config: CONFIG_LIQUIDACION_2026,
  };
  const sin = calcularPaquete(base);
  const con = calcularPaquete({ ...base, prorrateoUltimoMes: true });
  assert.equal(sin.desglosePaquete?.mesesCompletos, 7);
  assert.equal(sin.totalUsd, 7 * 7 * 10);
  assert.ok(con.totalUsd > sin.totalUsd);
  const conv = calcularConvencion({ ...base, modalidad: 'convencion' });
  assert.ok(conv.totalUsd > 0);
});

test('conceptos: códigos del sistema y concepto propio BONOTR', () => {
  assert.equal(codigoConceptoLinea('SUELDO'), '001');
  assert.equal(codigoConceptoLinea('IVSS', 'patronal'), '021');
  assert.equal(codigoConceptoLinea('RPE'), '022');
  assert.equal(codigoConceptoLinea('ISLR'), '029');
  assert.equal(codigoConceptoLinea('CESTA'), '030');
  const v = validarConceptoPropio({ codigo: 'bonotr', nombre: 'Bono de transporte', tipo: 'asignacion' });
  assert.equal(v.ok, true);
  const malo = validarConceptoPropio({ codigo: '001', nombre: 'Sueldo', tipo: 'asignacion' });
  assert.equal(malo.ok, false);
});
