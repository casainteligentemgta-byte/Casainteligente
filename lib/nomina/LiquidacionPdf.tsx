import React from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { ResultadoLiquidacion } from '@/lib/nomina/liquidacionEtapa5';

export type MetaLiquidacionPdf = {
  empresa: string;
  empresaRif?: string | null;
  trabajadorNombre: string;
  trabajadorCedula: string;
  cargoOficio?: string | null;
  obra?: string | null;
  modalidadEtiqueta: string;
  firmaPngDataUrl?: string | null;
  firmaAt?: string | null;
  estado?: string | null;
  /** Etapa 6: título propio, p. ej. liquidación final (finiquito). */
  titulo?: string | null;
};

const s = StyleSheet.create({
  page: { padding: 36, fontFamily: 'Times-Roman', fontSize: 10, color: '#111' },
  h1: { fontFamily: 'Times-Bold', fontSize: 13, textAlign: 'center', marginBottom: 2 },
  h2: { fontFamily: 'Times-Bold', fontSize: 11, textAlign: 'center', marginBottom: 8 },
  meta: { fontSize: 9, marginBottom: 2, lineHeight: 1.35 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#ccc', paddingVertical: 4 },
  colConc: { width: '58%' },
  colUsd: { width: '20%', textAlign: 'right' },
  colVes: { width: '22%', textAlign: 'right' },
  head: { fontFamily: 'Times-Bold', fontSize: 8, textTransform: 'uppercase', marginTop: 8 },
  det: { fontSize: 7.5, color: '#555' },
  total: { fontFamily: 'Times-Bold', marginTop: 6, fontSize: 11 },
  leyenda: { marginTop: 10, padding: 6, borderWidth: 0.8, borderColor: '#333', fontSize: 9, lineHeight: 1.35, fontFamily: 'Times-Bold' },
  nota: { marginTop: 6, fontSize: 7.5, lineHeight: 1.3, color: '#333' },
  firma: { marginTop: 26, flexDirection: 'row', justifyContent: 'space-between' },
  cajaFirma: { width: '45%', textAlign: 'center', fontSize: 8 },
  linea: { marginTop: 28, borderTopWidth: 0.8, borderTopColor: '#000', paddingTop: 4 },
  firmaImg: { width: 120, height: 40, objectFit: 'contain', alignSelf: 'center' },
});

const usd = (n: number) => 'USD ' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ves = (n: number) => 'Bs. ' + n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const f = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? d + '/' + m + '/' + y : iso;
};

export function LiquidacionPdf({ meta, calc }: { meta: MetaLiquidacionPdf; calc: ResultadoLiquidacion }) {
  const t = calc.tiempo;
  const titulo = meta.titulo
    ? meta.titulo
    : calc.modalidad === 'paquete'
      ? 'LIQUIDACIÓN POR PAQUETE'
      : calc.modalidad === 'convencion'
        ? 'LIQUIDACIÓN SEGÚN LA CONVENCIÓN COLECTIVA DE LA CONSTRUCCIÓN'
        : 'LIQUIDACIÓN DE PRESTACIONES SOCIALES Y DEMÁS BENEFICIOS';
  return (
    <Document>
      <Page size="LETTER" style={s.page}>
        <Text style={s.h1}>{meta.empresa || 'Entidad de trabajo'}</Text>
        {meta.empresaRif ? <Text style={s.h2}>RIF {meta.empresaRif}</Text> : null}
        <Text style={s.h2}>{titulo}</Text>

        <Text style={s.meta}>Trabajador: {meta.trabajadorNombre} — C.I. {meta.trabajadorCedula}</Text>
        {meta.cargoOficio ? <Text style={s.meta}>Cargo / oficio: {meta.cargoOficio}</Text> : null}
        {meta.obra ? <Text style={s.meta}>Obra: {meta.obra}</Text> : null}
        <Text style={s.meta}>Modalidad: {meta.modalidadEtiqueta}</Text>
        <Text style={s.meta}>
          Relación de trabajo: desde {f(t.fechaInicio)} hasta {f(t.fechaFin)} · {t.mesesCompletos} mes(es) completo(s)
          {t.diasUltimoMes > 0 ? ' y ' + t.diasUltimoMes + ' día(s)' : ''} · {t.aniosCompletos} año(s) cumplido(s)
        </Text>
        <Text style={s.meta}>
          Salario diario: {usd(calc.salarioDiarioUsd)}
          {calc.modalidad !== 'paquete' ? ' · Salario normal diario: ' + usd(calc.salarioNormalDiarioUsd) : ''}
          {calc.salarioIntegralDiarioUsd != null ? ' · Salario integral diario: ' + usd(calc.salarioIntegralDiarioUsd) : ''}
        </Text>
        <Text style={s.meta}>
          Tasa BCV: {calc.tasaBcv.toFixed(4)} Bs/USD{calc.tasaBcvFecha ? ' · fecha ' + f(calc.tasaBcvFecha) : ''}
        </Text>

        <View style={[s.row, s.head]}>
          <Text style={s.colConc}>Concepto</Text>
          <Text style={s.colUsd}>USD</Text>
          <Text style={s.colVes}>Bolívares</Text>
        </View>
        {calc.lineas.map((l, i) => (
          <View key={l.codigo + '-' + i} style={s.row}>
            <View style={s.colConc}>
              <Text>{l.concepto}</Text>
              {l.detalle ? <Text style={s.det}>{l.detalle}</Text> : null}
            </View>
            <Text style={s.colUsd}>{usd(l.usd)}</Text>
            <Text style={s.colVes}>{ves(l.ves)}</Text>
          </View>
        ))}

        <Text style={s.total}>
          TOTAL A PAGAR: {usd(calc.totalUsd)}  =  {ves(calc.totalVes)}
        </Text>

        <Text style={s.leyenda}>{calc.leyenda}</Text>
        {calc.notas.map((n, i) => (
          <Text key={i} style={s.nota}>• {n}</Text>
        ))}
        <Text style={s.nota}>
          Montos en USD de referencia; el pago se hace en bolívares a la tasa BCV indicada. El trabajador puede
          manifestar su desacuerdo usando «Observar» en su enlace personal.
        </Text>

        <View style={s.firma}>
          <View style={s.cajaFirma}>
            <Text style={s.linea}>Entidad de trabajo</Text>
          </View>
          <View style={s.cajaFirma}>
            {meta.firmaPngDataUrl ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={meta.firmaPngDataUrl} style={s.firmaImg} />
            ) : null}
            <Text style={s.linea}>
              {meta.trabajadorNombre}
              {'\n'}Trabajador — C.I. {meta.trabajadorCedula}
              {meta.firmaAt ? '\nFirmado: ' + meta.firmaAt.slice(0, 19).replace('T', ' ') : ''}
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
