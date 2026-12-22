/**
 * Ejecutar: npx tsx --test lib/nomina/redondeoBcv.test.ts
 *
 * Cifras fijas: half-up a 2 decimales y conversión BCV.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { roundHalfUp2, usdAVes, vesAUsd } from './redondeoBcv';

describe('roundHalfUp2', () => {
  it('0.005 sube a 0.01', () => {
    assert.equal(roundHalfUp2(0.005), 0.01);
  });
  it('1.224 queda 1.22; 1.225 sube a 1.23', () => {
    assert.equal(roundHalfUp2(1.224), 1.22);
    assert.equal(roundHalfUp2(1.225), 1.23);
  });
  it('10.555 sube a 10.56', () => {
    assert.equal(roundHalfUp2(10.555), 10.56);
  });
  it('negativos: −1.225 → −1.23', () => {
    assert.equal(roundHalfUp2(-1.225), -1.23);
  });
  it('no finitos → 0', () => {
    assert.equal(roundHalfUp2(Number.NaN), 0);
    assert.equal(roundHalfUp2(Number.POSITIVE_INFINITY), 0);
  });
});

describe('conversión BCV', () => {
  /** Ejemplo: USD 33.00 × 200.00 = Bs 6.600,00 */
  it('USD → Bs y vuelta con tasa 200', () => {
    assert.equal(usdAVes(33, 200), 6600);
    assert.equal(vesAUsd(6600, 200), 33);
  });
  it('Bs 15.797,88 ÷ 200 = USD 78,99', () => {
    assert.equal(vesAUsd(15797.88, 200), 78.99);
  });
  it('tasa inválida → 0', () => {
    assert.equal(usdAVes(10, 0), 0);
    assert.equal(vesAUsd(10, -1), 0);
  });
});
