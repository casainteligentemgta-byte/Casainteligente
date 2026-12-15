import React from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { bloquesContrato } from '@/lib/contratos-obra/plantillas';
import type { FirmasContratoPdf } from '@/lib/contratos-obra/tipos';

/** Oficio legal venezolano: 8.5 × 13 in. */
const PAGE_SIZE: [number, number] = [612, 936];
const FONT = 'Times-Roman';
const FONT_BOLD = 'Times-Bold';
const SIZE = 9.5;

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingBottom: 40,
    paddingHorizontal: 42,
    fontFamily: FONT,
    fontSize: SIZE,
    lineHeight: 1.18,
    color: '#000',
  },
  titulo: {
    fontFamily: FONT_BOLD,
    fontSize: 11,
    textAlign: 'center',
    marginBottom: 6,
  },
  expediente: {
    fontFamily: FONT,
    fontSize: SIZE,
    textAlign: 'center',
    marginBottom: 8,
  },
  justified: {
    fontFamily: FONT,
    fontSize: SIZE,
    textAlign: 'justify',
    marginBottom: 6,
    lineHeight: 1.18,
  },
  heading: {
    fontFamily: FONT_BOLD,
    fontSize: SIZE,
  },
  nota: {
    fontFamily: FONT,
    fontSize: 8,
    textAlign: 'justify',
    marginTop: 8,
    color: '#111',
  },
  signatures: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  signBox: {
    width: '47%',
  },
  signLabel: {
    fontFamily: FONT_BOLD,
    fontSize: SIZE,
    marginBottom: 4,
  },
  signImg: {
    width: 140,
    height: 42,
    objectFit: 'contain',
    marginBottom: 2,
  },
  signLine: {
    borderBottomWidth: 1,
    borderBottomColor: '#000',
    height: 28,
    marginBottom: 4,
  },
  signMeta: {
    fontFamily: FONT,
    fontSize: 8.5,
    marginBottom: 1,
  },
});

type Props = {
  texto: string;
  trabajadorNombre: string;
  trabajadorCedulaFmt: string;
  representanteNombre: string;
  representanteCedulaFmt: string;
  firmas?: FirmasContratoPdf | null;
};

export function ContratoObraDeterminadaPdf({
  texto,
  trabajadorNombre,
  trabajadorCedulaFmt,
  representanteNombre,
  representanteCedulaFmt,
  firmas,
}: Props) {
  const bloques = bloquesContrato(texto);
  const notaHuella =
    firmas?.notaHuellaFisica !== false
      ? 'Nota: la firma autógrafa y la huella dactilar se recogerán también de forma física el primer día de trabajo, junto con este ejemplar.'
      : null;

  return (
    <Document>
      <Page size={PAGE_SIZE} style={styles.page} wrap>
        {bloques.map((b, i) => {
          if (b.tipo === 'titulo') {
            return (
              <Text key={i} style={styles.titulo}>
                {b.body}
              </Text>
            );
          }
          if (b.tipo === 'expediente') {
            return (
              <Text key={i} style={styles.expediente}>
                {b.body}
              </Text>
            );
          }
          if (b.tipo === 'clausula') {
            return (
              <Text key={i} style={styles.justified}>
                <Text style={styles.heading}>{b.heading} </Text>
                {b.body}
              </Text>
            );
          }
          return (
            <Text key={i} style={styles.justified}>
              {b.body}
            </Text>
          );
        })}

        {notaHuella ? <Text style={styles.nota}>{notaHuella}</Text> : null}

        <View style={styles.signatures} wrap={false}>
          <View style={styles.signBox}>
            <Text style={styles.signLabel}>POR LA ENTIDAD DE TRABAJO</Text>
            <Text style={styles.signMeta}>REPRESENTANTE LEGAL</Text>
            {firmas?.representantePngDataUrl ? (
              <Image src={firmas.representantePngDataUrl} style={styles.signImg} />
            ) : (
              <View style={styles.signLine} />
            )}
            <Text style={styles.signMeta}>NOMBRE: {representanteNombre}</Text>
            <Text style={styles.signMeta}>C.I. {representanteCedulaFmt}</Text>
          </View>
          <View style={styles.signBox}>
            <Text style={styles.signLabel}>POR EL TRABAJADOR</Text>
            {firmas?.trabajadorPngDataUrl ? (
              <Image src={firmas.trabajadorPngDataUrl} style={styles.signImg} />
            ) : (
              <View style={styles.signLine} />
            )}
            <Text style={styles.signMeta}>NOMBRE: {trabajadorNombre}</Text>
            <Text style={styles.signMeta}>C.I. {trabajadorCedulaFmt}</Text>
            <Text style={styles.signMeta}>(Huella Dactilar)</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
