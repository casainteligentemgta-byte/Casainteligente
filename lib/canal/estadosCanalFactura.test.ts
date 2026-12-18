import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  claseEstadoCanal,
  esEstadoDuplicadoCanal,
  esEstadoErrorRealCanal,
  etiquetaEstadoCanal,
  filaEnBandejaCanal,
} from './estadosCanalFactura'

describe('esEstadoDuplicadoCanal', () => {
  it('reconoce el estado propio y el rechazo humano con prefijo Duplicado:', () => {
    assert.equal(esEstadoDuplicadoCanal({ estado: 'duplicado' }), true)
    assert.equal(
      esEstadoDuplicadoCanal({ estado: 'rechazado', mensaje_error: 'Duplicado: foto repetida' }),
      true,
    )
    assert.equal(esEstadoDuplicadoCanal({ estado: 'error' }), false)
    assert.equal(
      esEstadoDuplicadoCanal({ estado: 'error', mensaje_error: 'Esta factura ya fue cargada' }),
      false,
    )
  })
})

describe('esEstadoErrorRealCanal', () => {
  it('solo marca fallos de lectura, no duplicados', () => {
    assert.equal(esEstadoErrorRealCanal({ estado: 'error' }), true)
    assert.equal(esEstadoErrorRealCanal({ estado: 'error_ocr' }), true)
    assert.equal(esEstadoErrorRealCanal({ estado: 'duplicado' }), false)
    assert.equal(esEstadoErrorRealCanal({ estado: 'extraido' }), false)
  })
})

describe('filaEnBandejaCanal', () => {
  it('activos oculta duplicados y rechazos; errores no incluye duplicados', () => {
    assert.equal(filaEnBandejaCanal({ estado: 'extraido' }, 'activos'), true)
    assert.equal(filaEnBandejaCanal({ estado: 'error' }, 'activos'), true)
    assert.equal(filaEnBandejaCanal({ estado: 'duplicado' }, 'activos'), false)
    assert.equal(filaEnBandejaCanal({ estado: 'rechazado' }, 'activos'), false)
    assert.equal(filaEnBandejaCanal({ estado: 'error' }, 'errores'), true)
    assert.equal(filaEnBandejaCanal({ estado: 'duplicado' }, 'errores'), false)
    assert.equal(filaEnBandejaCanal({ estado: 'duplicado' }, 'duplicados'), true)
    assert.equal(filaEnBandejaCanal({ estado: 'error' }, 'duplicados'), false)
    assert.equal(filaEnBandejaCanal({ estado: 'duplicado' }, 'todos'), true)
  })
})

describe('etiquetaEstadoCanal', () => {
  it('distingue duplicado de error', () => {
    assert.equal(etiquetaEstadoCanal('duplicado'), 'Duplicado')
    assert.equal(etiquetaEstadoCanal('error'), 'Error')
    assert.equal(etiquetaEstadoCanal('error_ocr'), 'Error OCR')
    assert.equal(claseEstadoCanal('duplicado').includes('zinc'), true)
    assert.equal(claseEstadoCanal('error').includes('red'), true)
  })
})
