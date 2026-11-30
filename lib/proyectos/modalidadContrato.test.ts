import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  esContratoCerrado,
  honorariosUsdSegunModalidad,
  parseModalidadContrato,
} from './modalidadContrato'

describe('modalidad de contrato de obra', () => {
  it('null / vacío / desconocido = administración delegada', () => {
    assert.equal(parseModalidadContrato(null), 'administracion_delegada')
    assert.equal(parseModalidadContrato(undefined), 'administracion_delegada')
    assert.equal(parseModalidadContrato(''), 'administracion_delegada')
    assert.equal(parseModalidadContrato('otra'), 'administracion_delegada')
    assert.equal(esContratoCerrado(null), false)
  })

  it('reconoce contrato cerrado', () => {
    assert.equal(parseModalidadContrato('contrato_cerrado'), 'contrato_cerrado')
    assert.equal(parseModalidadContrato('Contrato cerrado'), 'contrato_cerrado')
    assert.equal(esContratoCerrado('contrato_cerrado'), true)
  })

  it('cerrado fuerza honorarios 0 al guardar', () => {
    assert.equal(honorariosUsdSegunModalidad('contrato_cerrado', 51.05), 0)
    assert.equal(honorariosUsdSegunModalidad('administracion_delegada', 51.05), 51.05)
    assert.equal(honorariosUsdSegunModalidad(null, 10), 10)
  })
})
