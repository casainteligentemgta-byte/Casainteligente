import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  aplicarSalidaOrigenPrestamo,
  esTipoRecepcionPrestamo,
  etiquetaOrigenPrestamo,
  observacionesPrestamoRecepcion,
} from './prestamoRecepcionCampo';

describe('préstamo / transferencia en recepción de campo', () => {
  it('reconoce el tipo y etiqueta el origen (obra o texto libre)', () => {
    assert.equal(esTipoRecepcionPrestamo('prestamo'), true);
    assert.equal(esTipoRecepcionPrestamo('emergencia'), false);
    assert.equal(
      etiquetaOrigenPrestamo({ origenUbicacionNombre: 'Juan Griego', origenTexto: 'x' }),
      'Juan Griego',
    );
    assert.equal(
      etiquetaOrigenPrestamo({ origenTexto: 'Juan Griego (externo)' }),
      'Juan Griego (externo)',
    );
  });

  it('sin ubicación de origen deja la salida pendiente', async () => {
    const r = await aplicarSalidaOrigenPrestamo({} as SupabaseClient, {
      origenUbicacionId: null,
      origenTexto: 'Juan Griego',
      recepcionId: 'r1',
      lineas: [{ material_id: 'm1', cantidad: 48, descripcion: 'Cemento' }],
    });
    assert.equal(r.pendiente, true);
    assert.match(r.motivo ?? '', /Juan Griego/);
    assert.match(
      observacionesPrestamoRecepcion({ origen: 'Juan Griego', salidaPendiente: true }),
      /Salida en origen pendiente/,
    );
  });

  it('con almacén del sistema descuenta vía inv_stock_apply_delta', async () => {
    const llamadas: unknown[] = [];
    const supabase = {
      rpc: async (nombre: string, args: unknown) => {
        llamadas.push({ nombre, args });
        return { data: null, error: null };
      },
    } as unknown as SupabaseClient;
    const r = await aplicarSalidaOrigenPrestamo(supabase, {
      origenUbicacionId: 'ubi-jg',
      origenTexto: 'Juan Griego',
      destinoNombre: 'Rancho Flamboyant',
      recepcionId: 'r2',
      lineas: [{ material_id: 'm1', cantidad: 48, descripcion: 'Cemento' }],
    });
    assert.equal(r.pendiente, false);
    assert.equal(r.descontadas, 1);
    assert.equal(llamadas.length, 1);
    const call = llamadas[0] as { nombre: string; args: { p_tipo_movimiento: string; p_delta_disponible: number } };
    assert.equal(call.nombre, 'inv_stock_apply_delta');
    assert.equal(call.args.p_tipo_movimiento, 'transferencia_salida');
    assert.equal(call.args.p_delta_disponible, -48);
  });
});
