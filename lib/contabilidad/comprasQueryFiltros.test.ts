import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { orFiltroBusquedaCompras, parseMontoBusqueda } from './comprasQueryFiltros'
import { filtroOrIlike } from '@/lib/supabase/postgrestOrFilter'

describe('orFiltroBusquedaCompras', () => {
  it('cita comas y comillas para que no partan el .or()', () => {
    const term = 'Adaptador pvc af macho 1,1/2" pega'
    const filtro = orFiltroBusquedaCompras(term, [])
    const esperado = filtroOrIlike(
      ['supplier_name', 'supplier_rif', 'invoice_number'],
      term,
    )
    assert.equal(filtro, esperado)
    assert.match(String(filtro), /ilike\."%Adaptador pvc af macho 1,1\/2\\" pega%"/)
  })

  it('cita un RIF o factura con paréntesis y barra', () => {
    const filtro = orFiltroBusquedaCompras('J-30288171-2 (Pintor)', [])
    assert.equal(
      filtro,
      'supplier_name.ilike."%J-30288171-2 (Pintor)%",supplier_rif.ilike."%J-30288171-2 (Pintor)%",invoice_number.ilike."%J-30288171-2 (Pintor)%"',
    )
  })

  it('suma el monto numérico sin romper el ilike citado (150,50)', () => {
    assert.equal(parseMontoBusqueda('150,50'), 150.5)
    const filtro = orFiltroBusquedaCompras('150,50', [])
    assert.equal(
      filtro,
      'supplier_name.ilike."%150,50%",supplier_rif.ilike."%150,50%",invoice_number.ilike."%150,50%",total_amount.eq.150.5',
    )
  })

  it('agrega id.in con los ids de artículo y deja el ilike citado', () => {
    const ids = ['11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222']
    const filtro = orFiltroBusquedaCompras('cemento', ids)
    assert.equal(
      filtro,
      'supplier_name.ilike."%cemento%",supplier_rif.ilike."%cemento%",invoice_number.ilike."%cemento%",id.in.(11111111-1111-1111-1111-111111111111,22222222-2222-2222-2222-222222222222)',
    )
  })

  it('devuelve null si el término está vacío', () => {
    assert.equal(orFiltroBusquedaCompras('   ', []), null)
    assert.equal(orFiltroBusquedaCompras('', []), null)
  })
})
