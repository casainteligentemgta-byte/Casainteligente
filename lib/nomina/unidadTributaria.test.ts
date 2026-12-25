import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAMETROS_ISLR_DEFECTO, parametrosIslrDesdeFila } from '@/lib/nomina/islr';
import { incesPermitidoPorPerfil } from '@/lib/nomina/perfilLaboral';

test('UT por defecto: Bs. 43 en modo fijo', () => {
  assert.equal(PARAMETROS_ISLR_DEFECTO.unidad_tributaria_ves, 43);
  assert.equal(PARAMETROS_ISLR_DEFECTO.ut_modo, 'fijo');
  assert.equal(PARAMETROS_ISLR_DEFECTO.vigente_desde, '2025-06-02');
});

test('UT modo tasa BCV moneda de mayor valor usa la tasa del euro escrita a mano', () => {
  const fijo = parametrosIslrDesdeFila({ vigente_desde: '2025-06-02', unidad_tributaria_ves: 43, ut_modo: 'fijo' });
  assert.equal(fijo.unidad_tributaria_ves, 43);
  const euro = parametrosIslrDesdeFila({
    vigente_desde: '2026-12-31',
    unidad_tributaria_ves: 43,
    ut_modo: 'tasa_bcv_moneda_mayor',
    ut_tasa_bcv_moneda_mayor_ves: 1050.25,
  });
  assert.equal(euro.unidad_tributaria_ves, 1050.25);
  const sinTasa = parametrosIslrDesdeFila({ vigente_desde: '2026-12-31', unidad_tributaria_ves: 43, ut_modo: 'tasa_bcv_moneda_mayor' });
  assert.equal(sinTasa.unidad_tributaria_ves, null);
});

test('persona jurídica no privada no cambia el INCES', () => {
  assert.equal(incesPermitidoPorPerfil({ personaJuridicaPrivada: false }), true);
  assert.equal(incesPermitidoPorPerfil({ incesAplicaOverride: false }), false);
});
