import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  buscarFrmPendientesParaFactura,
  conFrmDescartada,
  filtrarFrmNoDescartadas,
  frmDescartadasDeExtracted,
  mensajeFrmPendientes,
} from './frmPendientesFactura'
import { crearSupabaseMemoria } from './__fakes__/supabaseMemoria'

const OBRA_RF = 'obra-rf'

function dbPintor() {
  return crearSupabaseMemoria({
    empresas: [{ id: 'emp-pintor', rif: 'J-30224690-3', nombre: 'LA TIENDA DEL PINTOR PAMPATAR, C.A' }],
    ci_recepciones_campo: [
      {
        id: 'rec-emg-si', proyecto_id: OBRA_RF, estado: 'registrado', factura_canal_pendiente_id: null,
        tipo: 'emergencia', num_doc: 'Si', proveedor_id: 'emp-pintor',
        proveedor_nombre: 'LA TIENDA DEL PINTOR PAMPATAR, C.A', created_at: '2026-11-23T15:39:10Z',
      },
      {
        id: 'rec-ya-conciliada', proyecto_id: OBRA_RF, estado: 'registrado', factura_canal_pendiente_id: 'f-x',
        tipo: 'nota_entrega', num_doc: '123', proveedor_id: 'emp-pintor', proveedor_nombre: 'PINTOR', created_at: '2026-11-01',
      },
    ],
    ci_recepciones_campo_lineas: [
      { recepcion_id: 'rec-emg-si', descripcion: 'Clavos de concreto 2.5', cantidad: 1, unidad: 'UND', material_id: 'm1', orden: 1 },
      { recepcion_id: 'rec-emg-si', descripcion: null, cantidad: '1', unidad: 'UND', material_id: 'm2', orden: 2 },
    ],
    global_inventory: [{ id: 'm2', name: 'Clavos de concreto 2.5' }],
  })
}

describe('buscarFrmPendientesParaFactura', () => {
  it('encuentra la emergencia «Si» por RIF del proveedor y trae sus materiales', async () => {
    const db = dbPintor()
    const r = await buscarFrmPendientesParaFactura(db.client as never, {
      proyectoId: OBRA_RF,
      proveedorRif: 'J302246903',
      proveedorNombre: 'LA TIENDA DEL PINTOR PAMPATAR, C.A',
    })
    assert.deepEqual(r.map((x) => x.id), ['rec-emg-si'])
    assert.equal(r[0].lineas.length, 2)
    assert.equal(r[0].lineas[1].descripcion, 'Clavos de concreto 2.5', 'sin descripción usa el nombre del material')
    assert.equal(r[0].lineas[1].cantidad, 1)
  })

  it('sin obra o sin proveedor no busca', async () => {
    const db = dbPintor()
    assert.deepEqual(await buscarFrmPendientesParaFactura(db.client as never, { proyectoId: '' }), [])
    assert.deepEqual(
      await buscarFrmPendientesParaFactura(db.client as never, { proyectoId: OBRA_RF, proveedorRif: '', proveedorNombre: '' }),
      [],
    )
  })
})

describe('«No corresponde»', () => {
  it('descartar y deshacer quedan en extracted.frm_descartadas', () => {
    const base = { invoice_number: '00000284' }
    const d = conFrmDescartada(base, 'rec-emg-si', true)
    assert.deepEqual(frmDescartadasDeExtracted(d), ['rec-emg-si'])
    assert.deepEqual(frmDescartadasDeExtracted(conFrmDescartada(d, 'rec-emg-si', true)), ['rec-emg-si'], 'sin duplicar')
    assert.deepEqual(frmDescartadasDeExtracted(conFrmDescartada(d, 'rec-emg-si', false)), [])
    assert.equal(d.invoice_number, '00000284', 'no toca el resto de la factura')
  })

  it('las descartadas dejan de bloquear', () => {
    const recs = [{ id: 'a' }, { id: 'b' }]
    assert.deepEqual(filtrarFrmNoDescartadas(recs, { frm_descartadas: ['a'] }).map((r) => r.id), ['b'])
    assert.deepEqual(filtrarFrmNoDescartadas(recs, null).map((r) => r.id), ['a', 'b'])
    assert.deepEqual(frmDescartadasDeExtracted({ frm_descartadas: 'basura' as never }), [])
  })

  it('el mensaje de bloqueo nombra los documentos y la salida', () => {
    const m = mensajeFrmPendientes([
      { id: 'x', num_doc: 'Si', tipo: 'emergencia', proveedor_nombre: 'P', created_at: '', lineas: [] },
    ])
    assert.match(m, /Emergencia Si/)
    assert.match(m, /No corresponde/)
  })
})

describe('confirmar-compra aplica la misma regla que la pantalla', () => {
  const route = readFileSync(
    join(process.cwd(), 'app/api/facturas-canal/pendientes/[id]/confirmar-compra/route.ts'),
    'utf8',
  )
  const ui = readFileSync(join(process.cwd(), 'components/contabilidad/ConfirmarCompraTelegramClient.tsx'), 'utf8')
  const buscar = readFileSync(join(process.cwd(), 'app/api/almacen/recepcion/buscar-pendientes/route.ts'), 'utf8')
  it('bloquea con 409 frm_pendiente salvo las marcadas «No corresponde»', () => {
    assert.match(route, /codigo: 'frm_pendiente'/)
    assert.match(route, /filtrarFrmNoDescartadas/)
    assert.match(route, /buscarFrmPendientesParaFactura/)
    assert.match(route, /status: 409/)
  })
  it('no bloquea gastos de entidad ni facturas ya registradas', () => {
    assert.match(route, /if \(!gastoEntidad && proyectoId\) \{\s*const bloqueo = await bloqueoPorFrmPendiente/)
    assert.match(route, /estado === 'confirmado' \|\| pen\?\.purchase_invoice_id/)
  })
  it('alerta y API usan la misma búsqueda', () => {
    assert.match(buscar, /buscarFrmPendientesParaFactura/)
  })
  it('la pantalla guarda «No corresponde» en la factura', () => {
    assert.match(ui, /conFrmDescartada\(extracted, recepcionId, descartar\)/)
    assert.match(ui, /descartadas=\{frmDescartadasDeExtracted\(extracted\)\}/)
  })
})
