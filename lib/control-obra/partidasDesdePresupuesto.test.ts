import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { partidasDesdeItemsPresupuesto, payloadPartidasObra } from './partidasDesdePresupuesto';
import { disciplinaDesdeCodigo, normalizarUnidadPartida } from './disciplinaPartida';

describe('partidas desde presupuesto aprobado', () => {
  it('mapea items comerciales sin copiar costos', () => {
    const partidas = partidasDesdeItemsPresupuesto([
      {
        nombre: 'Cámara IP 4MP',
        descripcion: 'PoE IR 30 m',
        codigo: 'CAM-01',
        qty: 12,
        unit_price: 180,
        costo: 90,
      },
      { nombre: 'Cerco 12 kV', codigo: 'CE-12', qty: 80, unitPrice: 22, unidad: 'ml' },
    ]);
    assert.equal(partidas.length, 2);
    assert.equal(partidas[0]?.codigo, 'CAM-01');
    assert.equal(partidas[0]?.cantidad_contratada, 12);
    assert.equal(partidas[0]?.precio_unitario, 180);
    assert.equal(partidas[0]?.disciplina, 'CCTV');
    assert.equal(partidas[1]?.unidad, 'ML');
    assert.equal(partidas[1]?.disciplina, 'Cerco eléctrico');
    const payload = payloadPartidasObra('obra-1', partidas);
    assert.equal('costo' in payload[0]!, false);
    assert.equal(payload[0]?.obra_id, 'obra-1');
  });

  it('normaliza unidad y código vacío', () => {
    assert.equal(normalizarUnidadPartida('m²'), 'M2');
    assert.equal(disciplinaDesdeCodigo('DOM-02'), 'Domótica');
    const p = partidasDesdeItemsPresupuesto([{ nombre: 'Punto de red', qty: 2, unit_price: 45 }]);
    assert.equal(p[0]?.codigo, 'P01');
  });
});
