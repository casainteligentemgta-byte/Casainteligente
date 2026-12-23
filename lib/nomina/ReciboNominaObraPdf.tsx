import React from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import type { ResultadoSemanaObra } from '@/lib/nomina/calcularSemanaObra';
import type { ResultadoNominaCompleta } from '@/lib/nomina/calcularNominaCompleta';
import { esResultadoCompleto, etiquetaFormaPago } from '@/lib/nomina/reciboMeta';
import { REFERENCIA_ACTA_HOMOLOGACION } from '@/lib/nomina/reglasPagoObra';

export type MetaReciboNomina = {
  cara: 'legal' | 'patio' | 'adelanto';
  empresa: string;
  empresaRif?: string;
  obra: string;
  trabajadorNombre: string;
  trabajadorCedula: string;
  cargoOficio?: string;
  nivelTabulador?: number | null;
  semanaInicio: string;
  semanaFin: string;
  formaPago?: string;
  tasaBcvFecha?: string | null;
  solicitudTexto?: string;
  firmanteNombre?: string;
  firmaPngDataUrl?: string | null;
};

const styles = StyleSheet.create({
  page: { padding: 36, fontFamily: 'Times-Roman', fontSize: 10, color: '#111' },
  h1: { fontFamily: 'Times-Bold', fontSize: 13, textAlign: 'center', marginBottom: 2 },
  h2: { fontFamily: 'Times-Bold', fontSize: 11, textAlign: 'center', marginBottom: 8 },
  meta: { fontSize: 9, marginBottom: 2, lineHeight: 1.35 },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#ccc',
    paddingVertical: 4,
  },
  colConc: { width: '58%' },
  colUsd: { width: '20%', textAlign: 'right' },
  colVes: { width: '22%', textAlign: 'right' },
  head: { fontFamily: 'Times-Bold', fontSize: 8, textTransform: 'uppercase', marginTop: 8 },
  total: { fontFamily: 'Times-Bold', marginTop: 6, fontSize: 11 },
  nota: { marginTop: 8, fontSize: 7.5, lineHeight: 1.3, color: '#333' },
  firma: { marginTop: 22, flexDirection: 'row', justifyContent: 'space-between' },
  cajaFirma: { width: '45%', textAlign: 'center', fontSize: 8 },
  linea: { marginTop: 28, borderTopWidth: 0.8, borderTopColor: '#000', paddingTop: 4 },
  firmaImg: { width: 120, height: 40, objectFit: 'contain', alignSelf: 'center' },
});

function fmtUsd(n: number) {
  return `USD ${n.toFixed(2)}`;
}
function fmtVes(n: number) {
  return `Bs. ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtFecha(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function titulo(cara: MetaReciboNomina['cara']) {
  if (cara === 'legal') return 'RECIBO DE PAGO';
  if (cara === 'patio') return 'RECIBO DE PAGO — RESUMEN';
  return 'SEMANA ADICIONAL — PAGO AL FINIQUITO (CLÁUSULA SÉPTIMA)';
}

export function ReciboNominaObraPdf({
  meta,
  calc,
}: {
  meta: MetaReciboNomina;
  calc: ResultadoSemanaObra | ResultadoNominaCompleta;
}) {
  const completo = esResultadoCompleto(calc) ? calc : null;
  const lineasFuente = completo?.lineasLegal ?? calc.lineasLegal;
  const lineasAsig = lineasFuente.filter((l) => !['IVSS', 'RPE', 'FAOV', 'ADEL'].includes(l.codigo));
  const lineasDed = lineasFuente.filter((l) => ['IVSS', 'RPE', 'FAOV', 'ADEL'].includes(l.codigo));
  const lineasPatio = meta.cara === 'patio' ? calc.lineasPatio : null;
  const esAdelanto = meta.cara === 'adelanto' || calc.tipo === 'adelanto_prestaciones';
  const netoUsd = completo?.netoUsd ?? calc.totalUsd;
  const netoVes = completo?.netoVes ?? calc.totalVes;
  const tasaFecha = completo?.tasaBcvFecha ?? meta.tasaBcvFecha ?? null;
  const oficioTxt = meta.cargoOficio || `${calc.oficio.codigo} ${calc.oficio.denominacion}`;
  const nivel = meta.nivelTabulador ?? calc.oficio.nivel;

  return (
    <Document>
      <Page size="LETTER" style={styles.page}>
        <Text style={styles.h1}>{meta.empresa || 'Entidad de trabajo'}</Text>
        {meta.empresaRif ? <Text style={styles.h2}>RIF {meta.empresaRif}</Text> : null}
        <Text style={styles.h2}>{titulo(meta.cara)}</Text>

        <Text style={styles.meta}>Obra: {meta.obra}</Text>
        <Text style={styles.meta}>
          Trabajador: {meta.trabajadorNombre} — C.I. {meta.trabajadorCedula}
        </Text>
        <Text style={styles.meta}>
          Cargo / oficio: {oficioTxt} · Nivel tabulador: {nivel}
        </Text>
        <Text style={styles.meta}>
          Periodo: {fmtFecha(meta.semanaInicio)} al {fmtFecha(meta.semanaFin)}
          {` · Días laborados: ${calc.diasLaborados} · Días pagados (Cl. 8): ${calc.diasPagados}`}
        </Text>
        <Text style={styles.meta}>
          Tasa BCV: {calc.tasaBcvPago.toFixed(4)} Bs/USD
          {tasaFecha ? ` · fecha ${fmtFecha(tasaFecha)}` : ''}
          {calc.tipo === 'semanal' ? ` · Anclaje cesta: ${calc.tasaAnclaCestaBcv.toFixed(4)} Bs/USD` : ''}
        </Text>
        <Text style={styles.meta}>Forma de pago: {etiquetaFormaPago(meta.formaPago)}</Text>

        {lineasPatio ? (
          <>
            <View style={[styles.row, styles.head]}>
              <Text style={styles.colConc}>Concepto</Text>
              <Text style={styles.colUsd}>USD</Text>
              <Text style={styles.colVes}>Bolívares</Text>
            </View>
            {lineasPatio.map((l) => (
              <View key={l.codigo} style={styles.row}>
                <Text style={styles.colConc}>{l.concepto}</Text>
                <Text style={styles.colUsd}>{fmtUsd(l.usd)}</Text>
                <Text style={styles.colVes}>{fmtVes(l.ves)}</Text>
              </View>
            ))}
          </>
        ) : (
          <>
            <View style={[styles.row, styles.head]}>
              <Text style={styles.colConc}>Asignaciones</Text>
              <Text style={styles.colUsd}>USD</Text>
              <Text style={styles.colVes}>Bolívares</Text>
            </View>
            {lineasAsig.map((l) => (
                <View key={l.codigo} style={styles.row}>
                  <Text style={styles.colConc}>{l.concepto}</Text>
                  <Text style={styles.colUsd}>{fmtUsd(l.usd)}</Text>
                  <Text style={styles.colVes}>{fmtVes(l.ves)}</Text>
                </View>
              ))}
            {completo ? (
              <Text style={styles.total}>
                SUBTOTAL ASIGNACIONES: {fmtUsd(completo.brutoUsd)} = {fmtVes(completo.brutoVes)}
              </Text>
            ) : null}

            {lineasDed.length > 0 ? (
              <>
                <View style={[styles.row, styles.head]}>
                  <Text style={styles.colConc}>Deducciones</Text>
                  <Text style={styles.colUsd}>USD</Text>
                  <Text style={styles.colVes}>Bolívares</Text>
                </View>
                {lineasDed.map((l) => (
                  <View key={l.codigo} style={styles.row}>
                    <Text style={styles.colConc}>{l.concepto.replace(/^Deducción:\s*/, '')}</Text>
                    <Text style={styles.colUsd}>{fmtUsd(Math.abs(l.usd))}</Text>
                    <Text style={styles.colVes}>{fmtVes(Math.abs(l.ves))}</Text>
                  </View>
                ))}
              </>
            ) : null}
          </>
        )}

        <Text style={styles.total}>
          NETO A PAGAR: {fmtUsd(netoUsd)}  =  {fmtVes(netoVes)}
        </Text>

        {completo && meta.cara === 'legal' ? (
          <Text style={styles.nota}>
            Aportes patronales (no se descuentan al trabajador): IVSS {fmtUsd(completo.deducciones.aportesPatronales.ivssUsd)} ·
            RPE {fmtUsd(completo.deducciones.aportesPatronales.rpeUsd)} · FAOV {fmtUsd(completo.deducciones.aportesPatronales.faovUsd)} ·
            INCES {fmtUsd(completo.deducciones.aportesPatronales.incesUsd)}
            {completo.deducciones.aportesPatronales.pensionesUsd != null
              ? ' · Pensiones ' + fmtUsd(completo.deducciones.aportesPatronales.pensionesUsd)
              : ''}
            {completo.deducciones.aportesPatronales.lopcymatUsd != null
              ? ' · LOPCYMAT ' + fmtUsd(completo.deducciones.aportesPatronales.lopcymatUsd)
              : ''}
            . {completo.deducciones.incesUtilidadesNota}
          </Text>
        ) : null}

        {meta.cara === 'legal' && calc.tipo === 'semanal' ? (
          <Text style={styles.nota}>
            Recibo de pago (art. 106 LOTTT; Cl. 46). Salario básico: tabulador del {REFERENCIA_ACTA_HOMOLOGACION}.
            Cesta ticket y complemento de alimentación no salariales. Recargos: LOTTT arts. 117, 118 y 120
            (o Convención si es mayor). Deducciones: IVSS 4%, RPE 0,5% y FAOV 1% sobre salario normal
            (cesta y complemento excluidos; IVSS/RPE con tope de 5 salarios mínimos). Montos en USD de
            referencia; el pago se hace en bolívares al BCV de la fecha indicada.
          </Text>
        ) : null}

        {esAdelanto ? (
          <Text style={styles.nota}>
            Semana adicional Cláusula SÉPTIMA (pago al finiquito).{' '}
            {meta.solicitudTexto?.trim() ? `Declaración: ${meta.solicitudTexto.trim()}` : ''}
          </Text>
        ) : null}

        <View style={styles.firma}>
          <View style={styles.cajaFirma}>
            <Text style={styles.linea}>Entidad de trabajo</Text>
          </View>
          <View style={styles.cajaFirma}>
            {meta.firmaPngDataUrl ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={meta.firmaPngDataUrl} style={styles.firmaImg} />
            ) : null}
            <Text style={styles.linea}>
              {meta.firmanteNombre || meta.trabajadorNombre}
              {'\n'}Trabajador — C.I. {meta.trabajadorCedula}
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
