import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { formatPorcentaje, formatUsd } from '@/lib/control-obra/calcularAvance';
import {
  filasExcelMediciones,
  filasExcelPartidas,
  resumenValuacion,
  type ValuacionExportInput,
} from '@/lib/control-obra/exportarValuacion';

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 9, fontFamily: 'Helvetica', color: '#0F172A' },
  brand: { fontSize: 8, color: '#64748B', letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { fontSize: 16, fontFamily: 'Helvetica-Bold', marginTop: 4, marginBottom: 2 },
  sub: { fontSize: 10, color: '#475569', marginBottom: 12 },
  kpis: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  kpi: {
    flex: 1,
    borderWidth: 0.6,
    borderColor: '#E2E8F0',
    borderRadius: 4,
    padding: 8,
    backgroundColor: '#F8FAFC',
  },
  kpiLabel: { fontSize: 7, color: '#64748B', marginBottom: 2 },
  kpiValue: { fontSize: 11, fontFamily: 'Helvetica-Bold' },
  section: { fontSize: 11, fontFamily: 'Helvetica-Bold', marginTop: 10, marginBottom: 6 },
  th: { flexDirection: 'row', backgroundColor: '#E2E8F0', paddingVertical: 5, paddingHorizontal: 4 },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 0.4,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  cCod: { width: 52, fontFamily: 'Helvetica-Bold' },
  cDesc: { flex: 2.4 },
  cNum: { width: 58, textAlign: 'right' },
  cUnd: { width: 32, textAlign: 'center' },
  footer: { marginTop: 16, fontSize: 8, color: '#64748B' },
  note: { marginTop: 8, fontSize: 8, color: '#475569', lineHeight: 1.4 },
});

function fmt(n: number): string {
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function ValuacionPdfDocument(props: ValuacionExportInput & { generadoAt: string }) {
  const resumen = resumenValuacion(props);
  const partidas = filasExcelPartidas(props.partidas);
  const mediciones = filasExcelMediciones(props.partidas, props.mediciones).slice(0, 40);
  const muestra = props.obra.es_muestra;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>Casa Inteligente · Ejecución y Control de Obra</Text>
        <Text style={styles.title}>Valuación de avance</Text>
        <Text style={styles.sub}>
          {props.obra.nombre}
          {props.obra.ubicacion ? ` · ${props.obra.ubicacion}` : ''}
          {muestra ? ' · Muestra sin costo' : ''}
          {' · '}
          {props.generadoAt}
        </Text>

        <View style={styles.kpis}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Contratado</Text>
            <Text style={styles.kpiValue}>{formatUsd(resumen.contratadoUsd)}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Acumulado</Text>
            <Text style={styles.kpiValue}>{formatUsd(resumen.acumuladoUsd)}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>% físico</Text>
            <Text style={styles.kpiValue}>{formatPorcentaje(resumen.pctFisico)}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>{muestra ? 'Bruto' : 'Neto'}</Text>
            <Text style={styles.kpiValue}>
              {formatUsd(muestra ? resumen.brutoMediciones : resumen.netoUsd)}
            </Text>
          </View>
        </View>

        <Text style={styles.section}>Partidas</Text>
        <View style={styles.th}>
          <Text style={styles.cCod}>Cód.</Text>
          <Text style={styles.cDesc}>Descripción</Text>
          <Text style={styles.cUnd}>Und</Text>
          <Text style={styles.cNum}>Contratado</Text>
          <Text style={styles.cNum}>Acumulado</Text>
          <Text style={styles.cNum}>Saldo</Text>
          <Text style={styles.cNum}>%</Text>
        </View>
        {partidas.map((p) => (
          <View key={p.Código} style={styles.row} wrap={false}>
            <Text style={styles.cCod}>{p.Código}</Text>
            <Text style={styles.cDesc}>{p.Descripción.slice(0, 52)}</Text>
            <Text style={styles.cUnd}>{p.Unidad}</Text>
            <Text style={styles.cNum}>{fmt(p.Contratado)}</Text>
            <Text style={styles.cNum}>{fmt(p.Acumulado)}</Text>
            <Text style={styles.cNum}>{fmt(p['Saldo disp.'])}</Text>
            <Text style={styles.cNum}>{fmt(p['% contrato'])}</Text>
          </View>
        ))}

        <Text style={styles.section}>Deducciones (bruto → neto)</Text>
        <Text>
          Bruto {formatUsd(resumen.brutoMediciones)} − retención {resumen.retencionPct}% (
          {formatUsd(resumen.retencionUsd)}) − anticipo {resumen.anticipoPct}% (
          {formatUsd(resumen.anticipoUsd)}) = Neto {formatUsd(resumen.netoUsd)}.
        </Text>
        {muestra ? (
          <Text style={styles.note}>
            Esta obra es una muestra sin costo: retención y anticipo están en 0 % (neto = bruto).
          </Text>
        ) : null}

        {mediciones.length > 0 ? (
          <>
            <Text style={styles.section}>Mediciones incluidas</Text>
            <View style={styles.th}>
              <Text style={styles.cCod}>Fecha</Text>
              <Text style={styles.cDesc}>Partida</Text>
              <Text style={styles.cNum}>Cantidad</Text>
              <Text style={styles.cNum}>Importe</Text>
            </View>
            {mediciones.map((m, i) => (
              <View key={`${m.Fecha}-${m.Código}-${i}`} style={styles.row} wrap={false}>
                <Text style={styles.cCod}>{m.Fecha}</Text>
                <Text style={styles.cDesc}>
                  {m.Código} {m.Descripción.slice(0, 40)}
                </Text>
                <Text style={styles.cNum}>{fmt(m.Cantidad)}</Text>
                <Text style={styles.cNum}>{fmt(m['Importe USD'])}</Text>
              </View>
            ))}
          </>
        ) : null}

        <Text style={styles.footer}>
          Casa Inteligente · Documento de valuación · {props.obra.token_publico}
        </Text>
      </Page>
    </Document>
  );
}
