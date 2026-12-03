import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { listarMovimientosInventario } from './listarMovimientosInventario';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Cliente mínimo que registra cada .select() y devuelve filas vacías. */
function crearClienteRegistraSelects() {
  const selects: { tabla: string; select: string }[] = [];

  const from = (tabla: string) => {
    const b: Record<string, unknown> = {};
    const vacio = { data: [] as unknown[], error: null, count: 0 };
    const encadenar = () => b;
    b.select = (s: string) => {
      selects.push({ tabla, select: s });
      return b;
    };
    for (const m of ['eq', 'in', 'gt', 'gte', 'lt', 'lte', 'or', 'is', 'not', 'neq', 'order', 'limit', 'range', 'filter']) {
      b[m] = encadenar;
    }
    b.maybeSingle = () => Promise.resolve({ data: null, error: null, count: 0 });
    b.single = () => Promise.resolve({ data: null, error: null, count: 0 });
    b.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(vacio).then(resolve, reject);
    return b;
  };

  return { client: { from } as unknown as SupabaseClient, selects };
}

describe('cargarIngresosRecepcionCampo embed de ubicación', () => {
  it('pide inv_ubicaciones por la FK de destino, no la de origen del préstamo', async () => {
    const { client, selects } = crearClienteRegistraSelects();
    const result = await listarMovimientosInventario(client, { vista: 'ingresado', pageSize: 10 });
    assert.equal(result.filas.length, 0);

    const recepciones = selects.filter((s) => s.tabla === 'ci_recepciones_campo');
    assert.ok(recepciones.length >= 1, 'debe consultar ci_recepciones_campo');
    for (const s of recepciones) {
      assert.match(
        s.select,
        /ubicacion:inv_ubicaciones!ci_recepciones_campo_ubicacion_id_fkey\s*\(/,
        `select sin pista de FK de destino: ${s.select}`,
      );
      assert.doesNotMatch(s.select, /inv_ubicaciones\s*\(/);
      assert.doesNotMatch(s.select, /origen_prestamo_ubicacion_id_fkey/);
    }
  });
});
