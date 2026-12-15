/**
 * Tests: densidad del PDF de presupuesto (una hoja A4) y nombre de archivo.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filenamePresupuestoPdf,
  nombreDocumentoPresupuestoPdf,
} from './brand';
import { sheetModifierForItemCount } from './fitPrintOnePage';
import { buildPresupuestoPrintHtml, sanitizeBudgetItemsForPrint } from './html-impresion';

describe('nombreDocumentoPresupuestoPdf', () => {
  it('incluye marca y número P-', () => {
    assert.equal(
      nombreDocumentoPresupuestoPdf(501),
      'Presupuesto Casa Inteligente P-501',
    );
    assert.equal(
      nombreDocumentoPresupuestoPdf('P-512'),
      'Presupuesto Casa Inteligente P-512',
    );
  });

  it('filename con extensión', () => {
    assert.equal(
      filenamePresupuestoPdf('P-501', 'pdf'),
      'Presupuesto Casa Inteligente P-501.pdf',
    );
  });
});

describe('sheetModifierForItemCount', () => {
  it('pocos ítems → sin modificador', () => {
    assert.equal(sheetModifierForItemCount(0), '');
    assert.equal(sheetModifierForItemCount(7), '');
  });

  it('más de 7 → compact', () => {
    assert.equal(sheetModifierForItemCount(8), ' sheet--compact');
  });

  it('más de 14 → compact + many', () => {
    assert.equal(sheetModifierForItemCount(15), ' sheet--compact sheet--many');
  });

  it('más de 22 → ultra', () => {
    assert.equal(sheetModifierForItemCount(23), ' sheet--compact sheet--many sheet--ultra');
  });
});

describe('buildPresupuestoPrintHtml', () => {
  it('incluye script de ajuste a una página y clase de densidad', () => {
    const items = Array.from({ length: 16 }, (_, i) => ({
      qty: 1,
      unit_price: 10,
      discount: 0,
      product_data: { nombre: `Producto ${i + 1}` },
    }));
    const html = buildPresupuestoPrintHtml({
      customer_name: 'Cliente Demo',
      customer_rif: 'J-1',
      subtotal: 160,
      items,
      numero_correlativo: 501,
    });
    assert.match(html, /sheet--compact sheet--many/);
    assert.match(html, /beforeprint/);
    assert.match(html, /@page \{\s*size: A4 portrait/);
    assert.match(html, /page-break-inside:\s*avoid/);
    assert.match(html, /<title>Presupuesto Casa Inteligente P-501<\/title>/);
  });

  it('sanitize quita campos no imprimibles', () => {
    const out = sanitizeBudgetItemsForPrint([
      {
        qty: 2,
        unit_price: 5,
        discount: 0,
        product_data: { nombre: 'Cable', imagen: 'http://x/a.png' },
        imagen: 'http://x/b.png',
      },
    ]);
    assert.equal(out.length, 1);
    assert.equal(out[0]!.product_data?.nombre, 'Cable');
    assert.equal(out[0]!.qty, 2);
    assert.equal((out[0] as { imagen?: unknown }).imagen, undefined);
  });

  it('omite descripción de catálogo; conserva descuento e IVA en el HTML', () => {
    const html = buildPresupuestoPrintHtml(
      {
        customer_name: 'Cliente Demo',
        customer_rif: 'J-1',
        subtotal: 180,
        iva_pct: 16,
        items: [
          {
            qty: 2,
            unit_price: 100,
            discount: 10,
            product_data: { nombre: 'Cámara', descripcion: 'Visión nocturna', costo: 40 },
          },
        ],
        numero_correlativo: 501,
      },
      { tasaBcv: 40, tasaBcvFecha: '2026-03-05' },
    );
    assert.match(html, /Cámara/);
    assert.doesNotMatch(html, /Visión nocturna/);
    assert.match(html, /Desc\. 10%/);
    assert.match(html, /IVA \(16%\)/);
    assert.match(html, /TOTAL CON IVA/);
    assert.match(html, /Referencial/);
    assert.doesNotMatch(html, /costo|margen|ganancia/i);
  });
});
