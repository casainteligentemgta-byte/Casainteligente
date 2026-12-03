import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { asegurarMaterialesLineasCompra, claveMaterialLineaCompra } from './resolverMaterialIdPorSku'
import { crearSupabaseMemoria } from './__fakes__/supabaseMemoria'

const CONMUTADOR = 'CONMUTADOR NEVE 1 MOD. 3WAY BLANCO 09005 VIMAR (E)'

describe('asegurarMaterialesLineasCompra: mismo producto en dos líneas (ELECTRIMAX 00008195)', () => {
  it('la 2.ª línea reutiliza el material creado por la 1.ª y no se pierde', async () => {
    const db = crearSupabaseMemoria({}, { unicos: { global_inventory: ['sap_code'] } })
    const r = await asegurarMaterialesLineasCompra(
      db.client as never,
      [
        { descripcion: CONMUTADOR, item_code: '09005', unidad: 'UND', cantidad: 7, precio_unitario: 2233.46 },
        { descripcion: CONMUTADOR, item_code: '09005', unidad: 'UND', cantidad: 1, precio_unitario: 2233.53 },
      ],
      { proyectoId: 'p-th4', fecha: '2026-11-13' },
    )
    assert.equal(r.lineas.length, 2)
    assert.ok(r.lineas[0].material_id, 'línea 1 con material')
    assert.equal(r.lineas[1].material_id, r.lineas[0].material_id, 'línea 2 con el mismo material')
    assert.deepEqual(r.sinMatch, [])
    assert.equal(r.creados, 1)
    assert.equal(db.tablas.global_inventory.length, 1, 'no intenta crear el material dos veces')
    const total = r.lineas.filter((l) => l.material_id).reduce((s, l) => s + l.cantidad, 0)
    assert.equal(total, 8, 'las 8 unidades siguen con material (antes quedaban 7)')
  })

  it('si el SKU ya existía (carrera), lo toma en vez de dejar la línea sin material', async () => {
    const db = crearSupabaseMemoria(
      { global_inventory: [{ id: 'mat-otra-entidad', sap_code: '09005', name: 'Otro nombre', entidad_id: 'e-2' }] },
      { unicos: { global_inventory: ['sap_code'] } },
    )
    const r = await asegurarMaterialesLineasCompra(
      db.client as never,
      [{ descripcion: CONMUTADOR, item_code: '09005', unidad: 'UND', cantidad: 1, precio_unitario: 1 }],
      { proyectoId: 'p-th4', fecha: '2026-11-13' },
    )
    assert.equal(r.lineas[0].material_id, 'mat-otra-entidad')
    assert.deepEqual(r.sinMatch, [])
  })

  it('líneas distintas sin código siguen creando materiales distintos', async () => {
    const db = crearSupabaseMemoria({}, { unicos: { global_inventory: ['sap_code'] } })
    const r = await asegurarMaterialesLineasCompra(
      db.client as never,
      [
        { descripcion: 'Codo PVC 1/2', item_code: null, unidad: 'UND', cantidad: 2, precio_unitario: 1 },
        { descripcion: 'Tee PVC 1/2', item_code: null, unidad: 'UND', cantidad: 3, precio_unitario: 1 },
      ],
      { proyectoId: 'p-th4', fecha: '2026-11-13' },
    )
    assert.notEqual(r.lineas[0].material_id, r.lineas[1].material_id)
    assert.equal(db.tablas.global_inventory.length, 2)
  })

  it('la clave usa el SKU normalizado y, sin SKU, la descripción normalizada', () => {
    assert.equal(claveMaterialLineaCompra({ item_code: ' sap-09005 ', descripcion: 'x' }), 'sku:09005')
    assert.equal(
      claveMaterialLineaCompra({ item_code: null, descripcion: 'Codo  PVC ½"' }),
      claveMaterialLineaCompra({ item_code: '', descripcion: 'codo pvc ½' }),
    )
  })
})
