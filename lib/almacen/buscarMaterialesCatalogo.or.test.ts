import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buscarMaterialesCatalogo, buscarMaterialesPorPrefijo } from './buscarMaterialesCatalogo'
import { filtroOrIlike } from '@/lib/supabase/postgrestOrFilter'

const TERMINO_REAL = 'Adaptador pvc af macho 1,1/2" pega'

function clienteQueCapturaOr(): { client: object; box: { orArg: string | null } } {
  const box: { orArg: string | null } = { orArg: null }
  const builder = {
    select() {
      return this
    },
    neq() {
      return this
    },
    or(value: string) {
      box.orArg = value
      return this
    },
    order() {
      return this
    },
    limit() {
      return this
    },
    eq() {
      return this
    },
    then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
      return Promise.resolve({ data: [], error: null }).then(resolve, reject)
    },
  }
  return { client: { from: () => builder }, box }
}

describe('buscarMaterialesCatalogo arma un .or() citado', () => {
  it('no deja suelta la coma ni las comillas del término real', async () => {
    const { client, box } = clienteQueCapturaOr()
    await buscarMaterialesCatalogo(client as never, TERMINO_REAL)
    const esperado = filtroOrIlike(['name', 'sap_code'], TERMINO_REAL, 'contiene')
    assert.equal(box.orArg, esperado)
    assert.match(String(box.orArg), /ilike\."%Adaptador pvc af macho 1,1\/2\\" pega%"/)
  })
})

describe('buscarMaterialesPorPrefijo arma un .or() citado', () => {
  it('cita el mismo término en modo prefijo', async () => {
    const { client, box } = clienteQueCapturaOr()
    await buscarMaterialesPorPrefijo(client as never, TERMINO_REAL)
    const esperado = filtroOrIlike(['name', 'sap_code'], TERMINO_REAL, 'prefijo')
    assert.equal(box.orArg, esperado)
    assert.match(String(box.orArg), /ilike\."Adaptador pvc af macho 1,1\/2\\" pega%"/)
  })
})
