import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

describe('UI Reprocesar recepciones sin compra', () => {
  const ui = readFileSync(
    join(process.cwd(), 'components/almacen/ReprocesarRecepcionesSinCompra.tsx'),
    'utf8',
  );
  const page = readFileSync(
    join(process.cwd(), 'app/almacen/recepcion/reprocesar/page.tsx'),
    'utf8',
  );
  const recepcion = readFileSync(
    join(process.cwd(), 'app/almacen/recepcion/RecepcionCampoClient.tsx'),
    'utf8',
  );

  it('pide confirmación, permite lote y reintento por fila', () => {
    assert.match(ui, /Reprocesar recepciones sin compra/);
    assert.match(ui, /Reprocesar seleccionadas/);
    assert.match(ui, /Reprocesar todas/);
    assert.match(ui, /Reintentar/);
    assert.match(ui, /confirm\(/);
    assert.match(ui, /\/api\/almacen\/recepcion\/reprocesar-contabilidad/);
    assert.match(ui, /Filtrar por obra/);
  });

  it('está en /almacen/recepcion/reprocesar y enlazada desde recepción', () => {
    assert.match(page, /ReprocesarRecepcionesSinCompra/);
    assert.match(recepcion, /\/almacen\/recepcion\/reprocesar/);
    assert.match(recepcion, /tab === 'reprocesar'/);
  });
});
