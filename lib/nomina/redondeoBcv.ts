/**
 * Redondeo monetario a 2 decimales, half-up (0.005 → 0.01).
 * Se usa en USD y Bs. de nómina. No usa banker's rounding.
 */
export function roundHalfUp2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const sign = n < 0 ? -1 : 1;
  const shifted = Math.abs(n) * 100;
  // 0.5000000001 absorbe residuos binarios justo por debajo de .5 (p. ej. 1.225).
  const cents = Math.floor(shifted + 0.5000000001);
  return sign * (cents / 100);
}

export function usdAVes(usd: number, tasaBsPorUsd: number): number {
  if (!Number.isFinite(tasaBsPorUsd) || tasaBsPorUsd <= 0) return 0;
  return roundHalfUp2(usd * tasaBsPorUsd);
}

export function vesAUsd(ves: number, tasaBsPorUsd: number): number {
  if (!Number.isFinite(tasaBsPorUsd) || tasaBsPorUsd <= 0) return 0;
  return roundHalfUp2(ves / tasaBsPorUsd);
}
