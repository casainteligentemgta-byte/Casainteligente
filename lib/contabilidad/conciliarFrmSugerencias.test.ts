import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sugerirMaterialesLineasConciliacion } from './conciliarFrmConFacturaCanal'
import { crearSupabaseMemoria } from '@/lib/almacen/__fakes__/supabaseMemoria'

const E = 'ent-dimaquinas'

describe('sugerirMaterialesLineasConciliacion', () => {
  it('sugiere material por SKU sin crear nada y respeta material_id ya puesto', async () => {
    const db = crearSupabaseMemoria({
      global_inventory: [
        { id: 'mat-guante', sap_code: 'GLV-363', name: 'GUANTE TELA C/PEPITA NEGRO', entidad_id: E },
      ],
    })
    const out = await sugerirMaterialesLineasConciliacion(
      db.client as never,
      {
        invoice_number: '00000284',
        items: [
          { description: 'GUANTE : TELA C/PEPITA NEGRO 1 UND', item_code: 'GLV-363', quantity: 48, unit_price: 1.48 },
          { description: 'ZZZ PRODUCTO INEXISTENTE QWERTY', item_code: 'NOPE-1', quantity: 1, unit_price: 2 },
          { description: 'Ya vinculado', item_code: 'X', quantity: 1, unit_price: 1, material_id: 'mat-previo' },
        ],
      },
      { entidadId: E },
    )
    assert.equal(out.items?.[0].material_id, 'mat-guante')
    assert.equal(out.items?.[1].material_id, undefined)
    assert.equal(out.items?.[2].material_id, 'mat-previo')
    assert.equal(db.tablas.global_inventory.length, 1, 'no crea materiales')
  })

  it('si el catálogo falla, devuelve la factura tal cual (no bloquea la conciliación)', async () => {
    const roto = { from: () => { throw new Error('caído') } }
    const ex = { items: [{ description: 'Algo', item_code: 'A', quantity: 1, unit_price: 1 }] }
    const out = await sugerirMaterialesLineasConciliacion(roto as never, ex, { entidadId: E })
    assert.deepEqual(out, ex)
  })
})

describe('conciliar-frm devuelve advertencias', () => {
  const lib = readFileSync(join(process.cwd(), 'lib/contabilidad/conciliarFrmConFacturaCanal.ts'), 'utf8')
  const route = readFileSync(join(process.cwd(), 'app/api/contabilidad/compras/conciliar-frm/route.ts'), 'utf8')
  const card = readFileSync(join(process.cwd(), 'components/contabilidad/TarjetaSugerenciaConciliacionField.tsx'), 'utf8')
  it('la librería lee lineas_sin_material/advertencias de la RPC', () => {
    assert.match(lib, /lineas_sin_material/)
    assert.match(lib, /advertencias/)
  })
  it('el API las reenvía y la tarjeta las muestra', () => {
    assert.match(route, /advertencias: result\.advertencias/)
    assert.match(card, /toast\.warning/)
  })
})
