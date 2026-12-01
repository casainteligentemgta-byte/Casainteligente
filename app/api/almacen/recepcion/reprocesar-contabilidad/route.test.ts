import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

describe('POST /api/almacen/recepcion/reprocesar-contabilidad', () => {
  const codigo = readFileSync(
    join(process.cwd(), 'app/api/almacen/recepcion/reprocesar-contabilidad/route.ts'),
    'utf8',
  );

  it('exige los mismos permisos que el reintento individual y reutiliza la función de lote', () => {
    assert.match(codigo, /requireAlgunPermisoWeb/);
    assert.match(codigo, /almacen\.ingreso/);
    assert.match(codigo, /compra\.registrar/);
    assert.match(codigo, /reprocesarRecepcionesSinCompra/);
    assert.match(codigo, /supabaseAdminForRoute/);
  });
});
