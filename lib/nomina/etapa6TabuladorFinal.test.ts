import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nivelDelCargo, salarioTabuladorDelCargo, tabuladorVigente, vesAUsd4 } from '@/lib/nomina/tabuladorObrero';
import { inferirClasePagoObra, oficioReciboLegal, semanaAdicionalFijaUsd } from '@/lib/nomina/reglasPagoObra';
import {
  CONFIG_LIQUIDACION_2026,
  calcularComparado,
  type EntradaLiquidacion,
} from '@/lib/nomina/liquidacionEtapa5';
import { calcularLiquidacionFinal } from '@/lib/nomina/liquidacionFinalEtapa6';

describe('tabulador del obrero según el cargo', () => {
  it('nivel por código y por nombre', () => {
    assert.equal(nivelDelCargo('2.1'), 2);
    assert.equal(nivelDelCargo('5.1'), 5);
    assert.equal(nivelDelCargo(null, 'ayudante'), 2);
    assert.equal(nivelDelCargo(null, null), null);
  });
  it('usa la vigencia más reciente que no supera la fecha', () => {
    const filas = [
      { nivel: 2, salario_diario_ves: 1000, vigencia_desde: '2026-03-26' },
      { nivel: 2, salario_diario_ves: 2256.84, vigencia_desde: '2026-08-19' },
      { nivel: 2, salario_diario_ves: 3000, vigencia_desde: '2027-01-01' },
    ];
    const v = tabuladorVigente(filas, '2026-12-23');
    assert.equal(v.filas.find((f) => f.nivel === 2)?.salario_diario_ves, 2256.84);
    assert.equal(tabuladorVigente(filas, '2026-05-01').filas.find((f) => f.nivel === 2)?.salario_diario_ves, 1000);
  });
  it('sin tabla usa el homologado 2026; override del trabajador gana', () => {
    const s = salarioTabuladorDelCargo({ cargoCodigo: '3.2', filas: [], fecha: '2026-12-23' });
    assert.equal(s.nivel, 3);
    assert.equal(s.salarioDiarioVes, 2346.7);
    const o = salarioTabuladorDelCargo({ cargoCodigo: '3.2', overrideDiarioVes: 2500 });
    assert.equal(o.salarioDiarioVes, 2500);
    assert.equal(o.origen, 'override_trabajador');
    assert.equal(vesAUsd4(2256.84, 772.5441) > 0, true);
  });
  it('la nómina semanal usa el nivel del cargo real', () => {
    const o = oficioReciboLegal('clasificado', '3.2', 'ALBAÑIL DE 2da.');
    assert.equal(o.nivel, 3);
    assert.equal(o.diarioVes, 2346.7);
    const bd = oficioReciboLegal('clasificado', '3.2', null, [1, 2, 3000, 4, 5, 6, 7, 8, 9]);
    assert.equal(bd.diarioVes, 3000);
  });
});

function entrada(modalidad: 'paquete' | 'convencion'): EntradaLiquidacion {
  return {
    modalidad,
    fechaInicio: '2026-05-01',
    fechaFin: '2026-12-12',
    salarioDiarioUsd: 10,
    tasaBcv: 100,
    prorrateoUltimoMes: false,
    anticiposUsd: 50,
    config: CONFIG_LIQUIDACION_2026,
    tasasInteres: [],
  };
}

describe('liquidación final (finiquito)', () => {
  it('paquete: salario pendiente + paquete + Cl. SÉPTIMA − anticipos; art. 92 = paquete en despido injustificado (doble)', () => {
    const e = entrada('paquete');
    const comp = calcularComparado(e, true);
    const r = calcularLiquidacionFinal({
      motivo: 'despido_injustificado',
      fechaEgreso: e.fechaFin,
      diasPendientes: 5,
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      beneficios: comp.aplicada,
      comparacion: comp,
      cargoCodigo: '2.1',
      cargoNombre: 'AYUDANTE',
    });
    assert.equal(r.resumen.salarioPendienteUsd, 50);
    assert.equal(r.resumen.indemnizacionAplica, true);
    assert.equal(r.resumen.indemnizacionUsd, comp.aplicada.subtotalUsd);
    assert.equal(comp.aplicada.subtotalUsd, 490);
    // 01/05/2026 a 12/12/2026 = 226 días calendario → 32 semanas → 8 semanas adicionales × USD 90 (ayudante, monto fijo)
    assert.equal(comp.aplicada.tiempo.diasTotales, 226);
    assert.equal(r.resumen.septimaSemanas, 8);
    assert.equal(r.resumen.septimaUsd, 720);
    assert.equal(r.resumen.septimaClase, 'ayudante');
    assert.equal(r.resumen.septimaMontoSemanaUsd, 90);
    const lineaSep = r.resultado.lineas.find((l) => l.codigo === 'SEPTIMA');
    assert.match(lineaSep?.concepto ?? '', /8 × USD 90\.00 \(ayudante, monto fijo\)/);
    const lineaIndem = r.resultado.lineas.find((l) => l.codigo === 'INDEM_92');
    assert.match(lineaIndem?.concepto ?? '', /paquete pagado doble/);
    const esperado = Math.round((50 + 490 + 720 + 490 - 50) * 100) / 100;
    assert.equal(r.resultado.totalUsd, esperado);
    const apagada = calcularLiquidacionFinal({
      motivo: 'despido_injustificado',
      fechaEgreso: e.fechaFin,
      diasPendientes: 5,
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      beneficios: comp.aplicada,
      indemnizacionArt92EnPaquete: false,
    });
    assert.equal(apagada.resumen.indemnizacionAplica, false);
    const manual = calcularLiquidacionFinal({
      motivo: 'renuncia',
      fechaEgreso: e.fechaFin,
      diasPendientes: 0,
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      beneficios: comp.aplicada,
      septimaSemanasManual: 3,
      cargoCodigo: '2.1',
    });
    assert.equal(manual.resumen.septimaUsd, 270);
    assert.equal(manual.resumen.indemnizacionUsd, 0);
    const pagadas = calcularLiquidacionFinal({
      motivo: 'renuncia',
      fechaEgreso: e.fechaFin,
      diasPendientes: 0,
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      beneficios: comp.aplicada,
      septimaSemanasPagadas: 2,
      cargoCodigo: '2.1',
    });
    assert.equal(pagadas.resumen.septimaSemanas, 6);
    assert.equal(pagadas.resumen.septimaUsd, 540);
    console.log('ejemplo paquete', JSON.stringify(r.resumen));
  });
  it('Cl. SÉPTIMA con monto fijo: clasificado USD 115; monto manual manda; no depende del salario diario', () => {
    const e = entrada('paquete');
    const comp = calcularComparado(e, true);
    const base = {
      motivo: 'renuncia' as const,
      fechaEgreso: e.fechaFin,
      diasPendientes: 0,
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      beneficios: comp.aplicada,
    };
    // misma regla que la nómina semanal: niveles 1–2 o «ayudante» → ayudante; el resto → clasificado
    assert.equal(inferirClasePagoObra('5.1', 'ALBAÑIL DE 1ra.'), 'clasificado');
    const cl = calcularLiquidacionFinal({ ...base, cargoCodigo: '5.1', cargoNombre: 'ALBAÑIL DE 1ra.' });
    assert.equal(cl.resumen.septimaClase, 'clasificado');
    assert.equal(cl.resumen.septimaMontoSemanaUsd, semanaAdicionalFijaUsd('clasificado'));
    assert.equal(cl.resumen.septimaUsd, 8 * 115);
    const porNombre = calcularLiquidacionFinal({ ...base, cargoCodigo: null, cargoNombre: 'Ayudante general' });
    assert.equal(porNombre.resumen.septimaUsd, 8 * 90);
    const otroSalario = calcularLiquidacionFinal({ ...base, salarioDiarioUsd: 25, cargoCodigo: '5.1' });
    assert.equal(otroSalario.resumen.septimaUsd, 8 * 115);
    const montoManual = calcularLiquidacionFinal({ ...base, cargoCodigo: '5.1', septimaManualUsd: 300 });
    assert.equal(montoManual.resumen.septimaUsd, 300);
  });
  it('convención con despido injustificado: indemnización = prestaciones', () => {
    const e = entrada('convencion');
    const comp = calcularComparado(e, true);
    const r = calcularLiquidacionFinal({
      motivo: 'despido_injustificado',
      fechaEgreso: e.fechaFin,
      diasPendientes: 5,
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      beneficios: comp.aplicada,
      comparacion: comp,
    });
    assert.equal(r.resumen.indemnizacionAplica, true);
    assert.equal(r.resumen.indemnizacionUsd, r.resumen.prestacionesBaseIndemnizacionUsd);
    assert.ok(r.resumen.indemnizacionUsd > 0);
    console.log('ejemplo convencion', JSON.stringify(r.resumen));
    const ren = calcularLiquidacionFinal({
      motivo: 'renuncia',
      fechaEgreso: e.fechaFin,
      diasPendientes: 0,
      salarioDiarioUsd: 10,
      tasaBcv: 100,
      beneficios: comp.aplicada,
    });
    assert.equal(ren.resumen.indemnizacionUsd, 0);
  });
});
