import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  incesPermitidoPorPerfil,
  lineaRegistrosPatrono,
  perfilDesdeFila,
  tasaIvssPatronalPorClase,
  validarPerfilLaboral,
} from './perfilLaboral';
import {
  aplicarPoliticaAConfigLiquidacion,
  aplicarPoliticaAConfigNomina,
  criteriosDePolitica,
  politicaDesdeFila,
  politicaVigenteEn,
  validarPoliticaLaboral,
} from './politicaLaboral';
import { calcularDeducciones } from './calcularDeducciones';
import { CONFIG_NOMINA_LEGAL_2026 } from './configNominaLegal';
import { CONFIG_LIQUIDACION_2026, diasBonoVacacionalAnio, diasUtilidadesAnuales, diasVacacionesAnio } from './liquidacionEtapa5';

const TASA = 100;

test('clase de riesgo IVSS: mínima 9 %, media 10 %, máxima 11 %', () => {
  assert.equal(tasaIvssPatronalPorClase('minima'), 0.09);
  assert.equal(tasaIvssPatronalPorClase('media'), 0.1);
  assert.equal(tasaIvssPatronalPorClase('maxima'), 0.11);
  assert.equal(tasaIvssPatronalPorClase(null), null);
});

test('IVSS patronal usa la clase de la entidad y el trabajador sigue en 4 %', () => {
  const base = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA });
  assert.equal(base.aportesPatronales.ivssVes, Math.round(base.baseIvssVes * 0.11 * 100) / 100);
  assert.equal(base.ivssVes, Math.round(base.baseIvssVes * 0.04 * 100) / 100);
  const media = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA, contextoPatronal: { ivssPatronalTasa: 0.1 } });
  assert.equal(media.aportesPatronales.ivssVes, Math.round(media.baseIvssVes * 0.1 * 100) / 100);
  assert.equal(media.ivssVes, base.ivssVes);
  const min = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA, contextoPatronal: { ivssPatronalTasa: 0.09 } });
  assert.equal(min.aportesPatronales.ivssVes, Math.round(min.baseIvssVes * 0.09 * 100) / 100);
  assert.equal(min.ivssPatronalTasa, 0.09);
});

test('INCES: desactivado en el perfil → no aplica; persona jurídica no privada no cambia el INCES; si no, umbral de trabajadores', () => {
  assert.equal(incesPermitidoPorPerfil({}), true);
  assert.equal(incesPermitidoPorPerfil({ personaJuridicaPrivada: true }), true);
  assert.equal(incesPermitidoPorPerfil({ personaJuridicaPrivada: false }), true);
  assert.equal(incesPermitidoPorPerfil({ incesAplicaOverride: false }), false);
  const seis = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA, contextoPatronal: { trabajadoresEntidad: 6 } });
  assert.equal(seis.aportesPatronales.incesVes, 20);
  const publica = calcularDeducciones({
    salarioNormalVes: 1000,
    tasaBcvPago: TASA,
    contextoPatronal: { trabajadoresEntidad: 6, incesPermitido: false },
  });
  assert.equal(publica.aportesPatronales.incesVes, 0);
  assert.equal(publica.incesAplica, false);
});

test('LOPCYMAT de la entidad sigue funcionando', () => {
  const e = calcularDeducciones({ salarioNormalVes: 1000, tasaBcvPago: TASA, contextoPatronal: { lopcymatTasa: 0.0344 } });
  assert.equal(e.aportesPatronales.lopcymatVes, 34.4);
});

test('validación del perfil: LOPCYMAT en porcentaje y registros', () => {
  const v = validarPerfilLaboral({
    ivss_clase_riesgo: 'media',
    persona_juridica_privada: 'no',
    lopcymat_tasa_pct: '3,44',
    registro_ivss_patrono: '  A123  ',
    cuenta_faov: '',
  });
  assert.equal(v.ok, true);
  if (v.ok) {
    assert.equal(v.fila.lopcymat_tasa, 0.0344);
    assert.equal(v.fila.persona_juridica_privada, false);
    assert.equal(v.fila.registro_ivss_patrono, 'A123');
    assert.equal(v.fila.cuenta_faov, null);
  }
  assert.equal(validarPerfilLaboral({ ivss_clase_riesgo: 'alto' }).ok, false);
  assert.equal(validarPerfilLaboral({ lopcymat_tasa_pct: '12' }).ok, false);
  const p = perfilDesdeFila('e1', { ivss_clase_riesgo: 'minima', lopcymat_tasa: '0.0188125' });
  assert.equal(p.ivss_clase_riesgo, 'minima');
  assert.equal(p.lopcymat_tasa, 0.0188125);
  assert.equal(
    lineaRegistrosPatrono({ registro_ivss_patrono: 'X1', numero_aportante_inces: 'N9' }),
    'IVSS patrono: X1 · Aportante INCES: N9',
  );
  assert.equal(lineaRegistrosPatrono({}), '');
});

test('política vigente: la más reciente con vigente_desde <= fecha', () => {
  const ps = [
    politicaDesdeFila({ entidad_id: 'e', vigente_desde: '2026-01-01', dias_utilidades: 30 }),
    politicaDesdeFila({ entidad_id: 'e', vigente_desde: '2026-07-01', dias_utilidades: 45 }),
    politicaDesdeFila({ entidad_id: 'e', vigente_desde: '2027-01-01', dias_utilidades: 60 }),
  ];
  assert.equal(politicaVigenteEn(ps, '2026-06-30')?.dias_utilidades, 30);
  assert.equal(politicaVigenteEn(ps, '2026-07-01')?.dias_utilidades, 45);
  assert.equal(politicaVigenteEn(ps, '2025-12-31'), null);
});

test('política aplicada a la nómina: cestaticket oficina, piso de pensiones y utilidades', () => {
  const p = politicaDesdeFila({
    entidad_id: 'e',
    vigente_desde: '2026-01-01',
    cestaticket_oficina_usd: 50,
    pensiones_piso_usd: 300,
    dias_utilidades_convencion: 120,
  });
  const cfg = aplicarPoliticaAConfigNomina(CONFIG_NOMINA_LEGAL_2026, p);
  assert.equal(cfg.cestaticket_oficina_mensual_usd, 50);
  assert.equal(cfg.cct_utilidades_dias_anuales, 120);
  assert.equal(cfg.utilidades_dias_anuales, 30);
  const sin = aplicarPoliticaAConfigNomina(CONFIG_NOMINA_LEGAL_2026, null);
  assert.equal(sin.cct_utilidades_dias_anuales, 100);
  assert.equal(sin.cestaticket_oficina_mensual_usd, 40);

  // Piso de pensiones: salario bajo, base mínima = piso × tasa × 12/52.
  const d0 = calcularDeducciones({ salarioNormalVes: 100, tasaBcvPago: TASA });
  assert.equal(d0.basePensionesVes, Math.round(240 * TASA * (12 / 52) * 100) / 100);
  const d1 = calcularDeducciones({ salarioNormalVes: 100, tasaBcvPago: TASA, config: cfg });
  assert.equal(d1.basePensionesVes, Math.round(300 * TASA * (12 / 52) * 100) / 100);
});

test('política aplicada a la liquidación: días y topes; convención conserva 100 salvo campo propio', () => {
  const p = politicaDesdeFila({
    entidad_id: 'e',
    vigente_desde: '2026-01-01',
    dias_utilidades: 45,
    vacaciones_dias_base: 15,
    vacaciones_tope_dias: 25,
    bono_vacacional_tope_dias: 28,
  });
  const c = aplicarPoliticaAConfigLiquidacion(CONFIG_LIQUIDACION_2026, p);
  assert.equal(diasUtilidadesAnuales(c), 45);
  assert.equal(c.cct_utilidades_dias_anuales, 100);
  assert.equal(diasVacacionesAnio(1, c), 15);
  assert.equal(diasVacacionesAnio(30, c), 25);
  assert.equal(diasBonoVacacionalAnio(30, c), 28);
  const igual = aplicarPoliticaAConfigLiquidacion(CONFIG_LIQUIDACION_2026, null);
  assert.deepEqual(igual, CONFIG_LIQUIDACION_2026);
});

test('validación de política y criterios por defecto', () => {
  assert.equal(validarPoliticaLaboral({}).ok, false);
  const v = validarPoliticaLaboral({ vigente_desde: '2026-01-01', dias_utilidades: '30', vacaciones_tope_dias: '10', vacaciones_dias_base: '15' });
  assert.equal(v.ok, false);
  const ok = validarPoliticaLaboral({
    vigente_desde: '2026-01-01',
    criterios_extra: [{ numero: 15, titulo: 'Otro', valor: 'x', base_legal: 'y' }],
  });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal((ok.fila.criterios_extra as unknown[]).length, 1);
  const cr = criteriosDePolitica(null, { cestaticketOficinaUsd: 40, cestaticketObreroVes: 135188, pensionesPisoUsd: 240 });
  assert.deepEqual(cr.map((c) => c.numero), [1, 6, 7, 9, 13, 14, 15, 16, 17]);
});
