import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  aplicarCorreccionAnioAExtracted,
  corregirAnioFechaDocumento,
  normalizarFechaDocumentoOcr,
  parseFechaDocumento,
} from './corregirAnioFechaDocumento';

/** 11 de diciembre de 2026, mediodía UTC (08:00 en Caracas). */
const REF_11_DIC_2026 = new Date('2026-12-11T12:00:00.000Z');

describe('parseFechaDocumento', () => {
  it('acepta YYYY-MM-DD y DD-MM-YYYY (formato VE)', () => {
    assert.equal(parseFechaDocumento('2026-12-11'), '2026-12-11');
    assert.equal(parseFechaDocumento('11-12-2020'), '2020-12-11');
    assert.equal(parseFechaDocumento('11/12/2020'), '2020-12-11');
    assert.equal(parseFechaDocumento('11.12.2026'), '2026-12-11');
  });

  it('expande año de 2 dígitos a 20xx', () => {
    assert.equal(parseFechaDocumento('11-12-20'), '2020-12-11');
    assert.equal(parseFechaDocumento('11/12/26'), '2026-12-11');
  });

  it('rechaza fechas imposibles', () => {
    assert.equal(parseFechaDocumento('2026-02-30'), null);
    assert.equal(parseFechaDocumento('ayer'), null);
    assert.equal(parseFechaDocumento(''), null);
  });
});

describe('corregirAnioFechaDocumento', () => {
  it('cambia 2020-12-11 a 2026-12-11 (OCR 6→0) el 11-dic-2026', () => {
    assert.equal(corregirAnioFechaDocumento('2020-12-11', REF_11_DIC_2026), '2026-12-11');
  });

  it('no toca el año actual ni el anterior (fecha legítima)', () => {
    assert.equal(corregirAnioFechaDocumento('2026-11-01', REF_11_DIC_2026), '2026-11-01');
    assert.equal(corregirAnioFechaDocumento('2025-06-15', REF_11_DIC_2026), '2025-06-15');
    assert.equal(corregirAnioFechaDocumento('2026-12-11', REF_11_DIC_2026), '2026-12-11');
  });

  it('corrige años futuros lejanos (p. ej. 2028) al más cercano a hoy', () => {
    assert.equal(corregirAnioFechaDocumento('2028-12-11', REF_11_DIC_2026), '2026-12-11');
  });

  it('corrige 2023 (cutoff de entrenamiento) en diciembre 2026', () => {
    assert.equal(corregirAnioFechaDocumento('2023-12-11', REF_11_DIC_2026), '2026-12-11');
  });

  it('conserva 2024 (hace 2 años: documento viejo posible, no OCR 6→0)', () => {
    assert.equal(corregirAnioFechaDocumento('2024-03-01', REF_11_DIC_2026), '2024-03-01');
  });
});

describe('normalizarFechaDocumentoOcr', () => {
  it('nota 00000269 La Tienda del Pintor: 11-12-2020 → 2026-12-11', () => {
    assert.equal(normalizarFechaDocumentoOcr('11-12-2020', REF_11_DIC_2026), '2026-12-11');
    assert.equal(normalizarFechaDocumentoOcr('2020-12-11', REF_11_DIC_2026), '2026-12-11');
    assert.equal(normalizarFechaDocumentoOcr('11-12-20', REF_11_DIC_2026), '2026-12-11');
  });

  it('acepta fecha ya correcta', () => {
    assert.equal(normalizarFechaDocumentoOcr('2026-12-11', REF_11_DIC_2026), '2026-12-11');
  });
});

describe('aplicarCorreccionAnioAExtracted por tipo de documento', () => {
  it('corrige nota_entrega_telegram con año 2020', () => {
    const r = aplicarCorreccionAnioAExtracted(
      {
        invoice_number: '00000269',
        supplier_name: 'La Tienda del Pintor',
        document_kind: 'nota_entrega_telegram',
        date: '2020-12-11',
      },
      REF_11_DIC_2026,
    );
    assert.equal(r.date, '2026-12-11');
    assert.equal(r.document_kind, 'nota_entrega_telegram');
  });

  it('corrige nota_entrega, factura y recibo con año 2020', () => {
    for (const kind of ['nota_entrega', 'factura', 'recibo', 'guia_despacho']) {
      const r = aplicarCorreccionAnioAExtracted(
        { document_kind: kind, date: '2020-12-11' },
        REF_11_DIC_2026,
      );
      assert.equal(r.date, '2026-12-11', kind);
    }
  });

  it('no cambia una factura con fecha del año anterior', () => {
    const r = aplicarCorreccionAnioAExtracted(
      { document_kind: 'factura', date: '2025-11-20' },
      REF_11_DIC_2026,
    );
    assert.equal(r.date, '2025-11-20');
  });

  it('es idempotente si la fecha ya está en el año actual', () => {
    const extracted = { document_kind: 'nota_entrega_telegram', date: '2026-12-11' };
    const r = aplicarCorreccionAnioAExtracted(extracted, REF_11_DIC_2026);
    assert.equal(r, extracted);
  });
});
