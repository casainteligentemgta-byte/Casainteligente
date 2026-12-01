import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

describe('GET /api/almacen/recepcion/sin-compra', () => {
  const codigo = readFileSync(join(process.cwd(), 'app/api/almacen/recepcion/sin-compra/route.ts'), 'utf8');

  it('exige almacen.ingreso o compra.registrar y lista con la función compartida', () => {
    assert.match(codigo, /requireAlgunPermisoWeb/);
    assert.match(codigo, /almacen\.ingreso/);
    assert.match(codigo, /compra\.registrar/);
    assert.match(codigo, /listarRecepcionesSinCompra/);
    assert.match(codigo, /supabaseAdminForRoute/);
  });
});
