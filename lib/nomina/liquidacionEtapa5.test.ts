/**
 * Ejecutar: npx tsx --test lib/nomina/liquidacionEtapa5.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG_LIQUIDACION_2026,
  calcularLiquidacion,
  calcularTiempoServicio,
  diasBonoVacacionalAnio,
  diasVacacionesAnio,
  resolverModalidad,
  LEYENDA_PAQUETE,
} from '@/lib/nomina/liquidacionEtapa5';

const cfg = { ...CONFIG_LIQUIDACION_2026 };

describe('tiempo de servicio', () => {
  it('7 meses y 12 días (ejemplo Neroca)', () => {
    // Ingreso 01/03/2026 → 7 meses = 01/10/2026; +12 días inclusive → egreso 12/10/2026.
    const t = calcularTiempoServicio('2026-03-01', '2026-10-12');
    assert.equal(t.mesesCompletos, 7);
    assert.equal(t.diasUltimoMes, 12);
    assert.equal(t.diasDelMesEnCurso, 31);
  });
  it('mes exacto', () => {
    const t = calcularTiempoServicio('2026-01-15', '2026-02-14');
    assert.equal(t.mesesCompletos, 1);
    assert.equal(t.diasUltimoMes, 0);
  });
  it('ingreso día 31', () => {
    const t = calcularTiempoServicio('2026-01-31', '2026-03-01');
    assert.equal(t.mesesCompletos, 1);
  });
});

describe('liquidación por paquete', () => {
  it('Neroca 78: USD 10/día, 7 meses y 12 días, mes de 31 → 517.10', () => {
    const r = calcularLiquidacion({
      modalidad: 'paquete',
      fechaInicio: '2026-03-01',
      fechaFin: '2026-10-12',
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      prorrateoUltimoMes: true,
      config: cfg,
    });
    assert.equal(r.desglosePaquete?.montoMesesUsd, 490);
    assert.equal(r.desglosePaquete?.montoProrrateoUsd, 27.1);
    assert.equal(r.totalUsd, 517.1);
    assert.equal(r.totalVes, 51710);
    assert.match(r.leyenda, /incluye prestaciones sociales, utilidades, vacaciones y bono vacacional/);
    assert.equal(r.leyenda, LEYENDA_PAQUETE);
  });
  it('sin prorrateo: solo meses completos', () => {
    const r = calcularLiquidacion({
      modalidad: 'paquete',
      fechaInicio: '2026-03-01',
      fechaFin: '2026-10-12',
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      prorrateoUltimoMes: false,
      config: cfg,
    });
    assert.equal(r.totalUsd, 490);
  });
  it('días del último mes manuales (asistencia)', () => {
    const r = calcularLiquidacion({
      modalidad: 'paquete',
      fechaInicio: '2026-03-01',
      fechaFin: '2026-10-12',
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      prorrateoUltimoMes: true,
      diasUltimoMesManual: 10,
      diasDelMesManual: 31,
      config: cfg,
    });
    // 490 + 10/31*70 = 490 + 22.58 = 512.58
    assert.equal(r.totalUsd, 512.58);
  });
  it('descuenta anticipos', () => {
    const r = calcularLiquidacion({
      modalidad: 'paquete',
      fechaInicio: '2026-03-01',
      fechaFin: '2026-09-30',
      salarioDiarioUsd: 10,
      tasaBcv: 50,
      prorrateoUltimoMes: true,
      anticiposUsd: 90,
      config: cfg,
    });
    assert.equal(r.subtotalUsd, 490);
    assert.equal(r.totalUsd, 400);
    assert.equal(r.totalVes, 20000);
  });
});

describe('liquidación de ley (LOTTT)', () => {
  it('días por año con topes', () => {
    assert.equal(diasVacacionesAnio(1, cfg), 15);
    assert.equal(diasVacacionesAnio(2, cfg), 16);
    assert.equal(diasVacacionesAnio(16, cfg), 30);
    assert.equal(diasVacacionesAnio(25, cfg), 30);
    assert.equal(diasBonoVacacionalAnio(1, cfg), 15);
    assert.equal(diasBonoVacacionalAnio(16, cfg), 30);
    assert.equal(diasBonoVacacionalAnio(40, cfg), 30);
  });

  it('1 año exacto, salario normal 10/día', () => {
    const r = calcularLiquidacion({
      modalidad: 'ley',
      fechaInicio: '2025-01-01',
      fechaFin: '2025-12-31',
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      prorrateoUltimoMes: false,
      config: cfg,
    });
    const d = r.desgloseLey!;
    assert.equal(r.tiempo.mesesCompletos, 12);
    assert.equal(d.vacacionesDias, 15);
    assert.equal(d.bonoVacacionalDias, 15);
    assert.equal(d.utilidadesDias, 30);
    // 4 trimestres × 15 = 60 días de garantía
    assert.equal(d.garantiaDias, 60);
    // integral = 10 + 10*30/360 + 10*15/360 = 11.25
    assert.equal(Number(r.salarioIntegralDiarioUsd!.toFixed(4)), 11.25);
    assert.equal(d.garantiaUsd, 675);
    assert.equal(d.retroactivoUsd, 337.5);
    assert.equal(d.prestacionesElegidas, 'garantia');
    // vac 150 + bono 150 + util 300 + prest 675 = 1275
    assert.equal(r.totalUsd, 1275);
    assert.equal(r.totalVes, 127500);
  });

  it('utilidades configurables (CCT 100 días) respetando topes', () => {
    const r = calcularLiquidacion({
      modalidad: 'ley',
      fechaInicio: '2025-01-01',
      fechaFin: '2025-06-30',
      salarioDiarioUsd: 10,
      tasaBcv: 1,
      prorrateoUltimoMes: false,
      config: { ...cfg, utilidades_dias_anuales: 100 },
    });
    assert.equal(r.desgloseLey!.utilidadesDias, 50);
  });

  it('menos de 3 meses: 5 días por mes o fracción', () => {
    const r = calcularLiquidacion({
      modalidad: 'ley',
      fechaInicio: '2026-01-01',
      fechaFin: '2026-02-10',
      salarioDiarioUsd: 10,
      tasaBcv: 1,
      prorrateoUltimoMes: false,
      config: cfg,
    });
    assert.equal(r.desgloseLey!.garantiaDias, 10);
  });

  it('fracción superior a 6 meses cuenta como año en el retroactivo', () => {
    const r = calcularLiquidacion({
      modalidad: 'ley',
      fechaInicio: '2025-01-01',
      fechaFin: '2025-08-15',
      salarioDiarioUsd: 10,
      tasaBcv: 1,
      prorrateoUltimoMes: false,
      config: cfg,
    });
    assert.equal(r.desgloseLey!.retroactivoAnios, 1);
  });
});

describe('modalidad por empresa / trabajador', () => {
  it('empresa paquete con prorrateo', () => {
    const m = resolverModalidad({ modalidad: 'paquete', prorrateo_ultimo_mes: true }, null);
    assert.deepEqual(m, { modalidad: 'paquete', prorrateoUltimoMes: true, origen: 'empresa' });
  });
  it('override del trabajador gana', () => {
    const m = resolverModalidad({ modalidad: 'paquete', prorrateo_ultimo_mes: true }, { modalidad: 'ley' });
    assert.equal(m.modalidad, 'ley');
    assert.equal(m.origen, 'trabajador');
  });
  it('sin configuración: ley', () => {
    assert.equal(resolverModalidad(null, null).modalidad, 'ley');
  });
});
