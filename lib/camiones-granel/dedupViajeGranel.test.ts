import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearFakeSupabase } from '@/lib/telegram/testing/fakeSupabase';
import {
  buscarViajeGranelDuplicado,
  esDuplicadoViajeGranel,
  VENTANA_DEDUP_MINUTOS,
  type ViajeGranelDedup,
} from '@/lib/camiones-granel/dedupViajeGranel';

const OBRA = 'e45497e0-5c4f-41dc-bc68-aa2274b1e100';
const MAT = '11111111-1111-4111-8111-111111111111';
const AHORA = new Date('2026-12-14T15:00:00.000Z');

function viaje(partial: Partial<ViajeGranelDedup> = {}): ViajeGranelDedup {
  return {
    id: 'v1',
    proyecto_id: OBRA,
    placa: 'ABC12D',
    material_id: MAT,
    m3: 12,
    created_at: '2026-12-14T14:55:00.000Z',
    ...partial,
  };
}

describe('anti-duplicado de viaje a granel', () => {
  it('detecta misma obra + placa + material + m³ el mismo día en la ventana', () => {
    assert.equal(
      esDuplicadoViajeGranel(viaje(), {
        proyectoId: OBRA,
        placa: 'ABC12D',
        materialId: MAT,
        m3: 12,
        ahora: AHORA,
      }),
      true,
    );
  });

  it('no es duplicado si pasaron más de 10 minutos', () => {
    assert.equal(
      esDuplicadoViajeGranel(viaje({ created_at: '2026-12-14T14:40:00.000Z' }), {
        proyectoId: OBRA,
        placa: 'ABC12D',
        materialId: MAT,
        m3: 12,
        ahora: AHORA,
        ventanaMinutos: VENTANA_DEDUP_MINUTOS,
      }),
      false,
    );
  });

  it('no es duplicado si cambia placa, material, m³ u obra', () => {
    const base = {
      proyectoId: OBRA,
      placa: 'ABC12D',
      materialId: MAT,
      m3: 12,
      ahora: AHORA,
    };
    assert.equal(esDuplicadoViajeGranel(viaje({ placa: 'XYZ99A' }), base), false);
    assert.equal(esDuplicadoViajeGranel(viaje({ material_id: 'otro' }), base), false);
    assert.equal(esDuplicadoViajeGranel(viaje({ m3: 8 }), base), false);
    assert.equal(esDuplicadoViajeGranel(viaje({ proyecto_id: 'otra' }), base), false);
  });

  it('consulta en BD y encuentra el viaje reciente', async () => {
    const db = crearFakeSupabase({
      ci_viajes_granel: [
        {
          id: 'v-reciente',
          proyecto_id: OBRA,
          placa: 'ABC12D',
          material_id: MAT,
          m3: 12,
          created_at: new Date(Date.now() - 2 * 60_000).toISOString(),
        },
      ],
    });
    const hit = await buscarViajeGranelDuplicado(db as unknown as SupabaseClient, {
      proyectoId: OBRA,
      placa: 'ABC12D',
      materialId: MAT,
      m3: 12,
    });
    assert.equal(hit?.id, 'v-reciente');
  });
});
