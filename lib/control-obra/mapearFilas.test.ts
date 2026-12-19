import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { esMigracionPendiente, mapearObra, mapearPartida, mapearSolicitud, mensajeErrorControlObra } from './mapearFilas';

describe('mapear filas control de obra', () => {
  it('obra mapea estado legado ejecucion → en_ejecucion', () => {
    const o = mapearObra({
      id: 'a',
      nombre: 'Casa',
      estado: 'ejecucion',
      porcentaje_retencion: '10',
      porcentaje_anticipo: 20,
      es_muestra: true,
      token_publico: 'tok',
    });
    assert.equal(o?.estado, 'en_ejecucion');
    assert.equal(o?.es_muestra, true);
    assert.equal(o?.porcentaje_retencion, 10);
  });

  it('partida usa partida_id de v_partidas_resumen', () => {
    const p = mapearPartida({
      partida_id: 'p1',
      obra_id: 'o1',
      codigo: 'CAM-01',
      descripcion: 'Cámara',
      unidad: 'UND',
      cantidad_contratada: 12,
      precio_unitario: 180,
      cantidad_acumulada: 5,
      activa: true,
      saldo_disponible: 7,
    });
    assert.equal(p.id, 'p1');
    assert.equal(p.disciplina, 'CCTV');
    assert.equal(p.saldo_disponible, 7);
  });

  it('solicitud y error de migración', () => {
    const s = mapearSolicitud({
      id: 's1',
      created_at: '2026-12-19',
      nombre_contacto: 'Luis',
      nombre_proyecto: 'Showroom',
      partidas: [{ codigo: 'CE-12', descripcion: 'Cerco', unidad: 'ML', cantidad_contratada: 10, precio_unitario: 22 }],
      estado: 'pendiente',
    });
    assert.equal(s.partidas.length, 1);
    assert.equal(s.partidas[0]?.unidad, 'ML');
    assert.equal(esMigracionPendiente('Could not find the table public.obras in the schema cache'), true);
    assert.match(mensajeErrorControlObra('Failed to fetch'), /conexión con Supabase/);
    assert.match(mensajeErrorControlObra('schema cache'), /423_control_obra/);
  });
});
