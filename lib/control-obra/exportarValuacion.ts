import {
  avanceBrutoDia,
  avanceBrutoLinea,
  avanceNetoDia,
  porcentajeContrato,
  porcentajeFisicoObra,
  roundControlObra,
  saldoDisponible,
} from '@/lib/control-obra/calcularAvance';
import type { MedicionControl, ObraControl, PartidaControl } from '@/lib/control-obra/tipos';

export type ValuacionExportInput = {
  obra: ObraControl;
  partidas: readonly PartidaControl[];
  mediciones: readonly MedicionControl[];
  generadoAt?: string;
};

export type FilaExcelPartida = {
  Código: string;
  Descripción: string;
  Unidad: string;
  Disciplina: string;
  Contratado: number;
  Acumulado: number;
  'Saldo disp.': number;
  '% contrato': number;
  'P.U. USD': number;
  'Importe contratado USD': number;
  'Importe acumulado USD': number;
  Activa: string;
};

export type FilaExcelMedicion = {
  Fecha: string;
  Código: string;
  Descripción: string;
  Cantidad: number;
  'P.U. USD': number;
  'Importe USD': number;
  Observación: string;
};

export type ResumenValuacion = {
  contratadoUsd: number;
  acumuladoUsd: number;
  saldoUsd: number;
  pctFisico: number;
  brutoMediciones: number;
  retencionPct: number;
  anticipoPct: number;
  retencionUsd: number;
  anticipoUsd: number;
  netoUsd: number;
};

export function resumenValuacion(input: ValuacionExportInput): ResumenValuacion {
  const { obra, partidas, mediciones } = input;
  const contratadoUsd = roundControlObra(
    partidas.reduce((a, p) => a + (p.cantidad_contratada || 0) * (p.precio_unitario || 0), 0),
  );
  const acumuladoUsd = roundControlObra(
    partidas.reduce((a, p) => a + (p.cantidad_acumulada || 0) * (p.precio_unitario || 0), 0),
  );
  const bruto = avanceBrutoDia(mediciones);
  const retencionPct = obra.porcentaje_retencion || 0;
  const anticipoPct = obra.porcentaje_anticipo || 0;
  const retencionUsd = roundControlObra(bruto * (retencionPct / 100));
  const anticipoUsd = roundControlObra(bruto * (anticipoPct / 100));
  const netoUsd = avanceNetoDia(bruto, retencionPct, anticipoPct);
  return {
    contratadoUsd,
    acumuladoUsd,
    saldoUsd: roundControlObra(contratadoUsd - acumuladoUsd),
    pctFisico: porcentajeFisicoObra(partidas),
    brutoMediciones: bruto,
    retencionPct,
    anticipoPct,
    retencionUsd,
    anticipoUsd,
    netoUsd,
  };
}

export function filasExcelPartidas(partidas: readonly PartidaControl[]): FilaExcelPartida[] {
  return partidas.map((p) => ({
    Código: p.codigo,
    Descripción: p.descripcion,
    Unidad: p.unidad,
    Disciplina: p.disciplina || '',
    Contratado: p.cantidad_contratada,
    Acumulado: p.cantidad_acumulada,
    'Saldo disp.':
      p.saldo_disponible ?? saldoDisponible(p.cantidad_contratada, p.cantidad_acumulada),
    '% contrato':
      p.porcentaje_contrato ?? porcentajeContrato(p.cantidad_contratada, p.cantidad_acumulada),
    'P.U. USD': p.precio_unitario,
    'Importe contratado USD': roundControlObra(p.cantidad_contratada * p.precio_unitario),
    'Importe acumulado USD': roundControlObra(p.cantidad_acumulada * p.precio_unitario),
    Activa: p.activa ? 'sí' : 'no',
  }));
}

export function filasExcelMediciones(
  partidas: readonly PartidaControl[],
  mediciones: readonly MedicionControl[],
): FilaExcelMedicion[] {
  const porId = new Map(partidas.map((p) => [p.id, p]));
  return mediciones.map((m) => {
    const p = porId.get(m.partida_id);
    const pu = m.precio_unitario || p?.precio_unitario || 0;
    return {
      Fecha: m.fecha,
      Código: p?.codigo ?? '',
      Descripción: p?.descripcion ?? '',
      Cantidad: m.cantidad_medida,
      'P.U. USD': pu,
      'Importe USD': avanceBrutoLinea(m.cantidad_medida, pu),
      Observación: m.observacion || '',
    };
  });
}

export function filasExcelObra(obra: ObraControl, resumen: ResumenValuacion, generadoAt: string) {
  return [
    { Campo: 'Obra', Valor: obra.nombre },
    { Campo: 'Ubicación', Valor: obra.ubicacion || '' },
    { Campo: 'Estado', Valor: obra.estado },
    { Campo: 'Cliente', Valor: obra.cliente_nombre || '' },
    { Campo: 'Muestra sin costo', Valor: obra.es_muestra ? 'sí' : 'no' },
    { Campo: 'Retención %', Valor: resumen.retencionPct },
    { Campo: 'Anticipo %', Valor: resumen.anticipoPct },
    { Campo: 'Contratado USD', Valor: resumen.contratadoUsd },
    { Campo: 'Acumulado USD', Valor: resumen.acumuladoUsd },
    { Campo: 'Saldo USD', Valor: resumen.saldoUsd },
    { Campo: '% físico', Valor: resumen.pctFisico },
    { Campo: 'Bruto mediciones USD', Valor: resumen.brutoMediciones },
    { Campo: 'Retención USD', Valor: resumen.retencionUsd },
    { Campo: 'Anticipo USD', Valor: resumen.anticipoUsd },
    { Campo: 'Neto USD', Valor: resumen.netoUsd },
    { Campo: 'Generado', Valor: generadoAt },
  ];
}

export function nombreArchivoValuacion(obraNombre: string, ext: 'xlsx' | 'pdf'): string {
  const slug = String(obraNombre || 'obra')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
    .slice(0, 60);
  return `valuacion-${slug || 'obra'}.${ext}`;
}
