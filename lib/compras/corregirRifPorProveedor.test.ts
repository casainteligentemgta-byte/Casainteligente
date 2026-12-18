import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  contrastarRifConProveedoresRegistrados,
  distanciaLevenshtein,
  distanciaRifCompacto,
  fuerzaCoincidenciaNombreProveedor,
} from './corregirRifPorProveedor'

const FERRETERIA = {
  rif: 'J-80145978-8',
  nombre: 'Ferretería Mundial, C.A.',
}

describe('distanciaLevenshtein / distanciaRifCompacto', () => {
  it('cuenta 1–2 dígitos del caso J-501459789 vs J-80145978-8', () => {
    assert.equal(distanciaRifCompacto('J-501459789', 'J-80145978-8'), 2)
    assert.equal(distanciaRifCompacto('J-80145978-8', 'J-80145978-8'), 0)
    assert.equal(distanciaRifCompacto('J-80145978-8', 'V-80145978-8'), null)
    assert.equal(distanciaLevenshtein('501459789', '801459788'), 2)
  })
})

describe('fuerzaCoincidenciaNombreProveedor', () => {
  it('normaliza sufijos C.A. y acepta inclusión', () => {
    assert.equal(
      fuerzaCoincidenciaNombreProveedor('FERRETERIA MUNDIAL CA', 'Ferretería Mundial, C.A.'),
      'exacto',
    )
    assert.equal(
      fuerzaCoincidenciaNombreProveedor('Ferretería Mundial sucursal Valencia', 'Ferretería Mundial'),
      'fuerte',
    )
    assert.equal(fuerzaCoincidenciaNombreProveedor('ABC', 'XYZ'), null)
  })
})

describe('contrastarRifConProveedoresRegistrados', () => {
  it('corrige 1–2 dígitos cuando el nombre del proveedor registrado coincide', () => {
    const d = contrastarRifConProveedoresRegistrados({
      rifLeido: 'J-501459789',
      nombreLeido: 'FERRETERIA MUNDIAL C.A.',
      proveedores: [FERRETERIA, { rif: 'J-12345678-9', nombre: 'Otra C.A.' }],
    })
    assert.equal(d.accion, 'corregir')
    if (d.accion === 'corregir') {
      assert.equal(d.rifCanonico, 'J-80145978-8')
      assert.equal(d.distancia, 2)
      assert.equal(d.anomalia.tipo, 'rif_corregido')
    }
  })

  it('no pisa un RIF que ya coincide exactamente', () => {
    const d = contrastarRifConProveedoresRegistrados({
      rifLeido: 'J-80145978-8',
      nombreLeido: 'Ferretería Mundial',
      proveedores: [FERRETERIA],
    })
    assert.equal(d.accion, 'igual')
  })

  it('advierte y no corrige si hay dos candidatos cercanos (ambigüedad)', () => {
    const d = contrastarRifConProveedoresRegistrados({
      rifLeido: 'J-80145978-9',
      nombreLeido: 'Ferretería Mundial',
      proveedores: [
        FERRETERIA,
        { rif: 'J-80145978-0', nombre: 'Ferretería Mundial del Este, C.A.' },
      ],
    })
    assert.equal(d.accion, 'advertir')
    if (d.accion === 'advertir') {
      assert.equal(d.candidatos.length, 2)
      assert.equal(d.anomalia.tipo, 'rif_sospechoso')
    }
  })

  it('no inventa corrección si el nombre no coincide', () => {
    const d = contrastarRifConProveedoresRegistrados({
      rifLeido: 'J-501459789',
      nombreLeido: 'Inversiones Distintas 2024, C.A.',
      proveedores: [FERRETERIA],
    })
    assert.equal(d.accion, 'nada')
  })

  it('advierte (sin corregir) si el nombre es exacto pero el RIF dista más de 2', () => {
    const d = contrastarRifConProveedoresRegistrados({
      rifLeido: 'J-11111111-1',
      nombreLeido: 'Ferretería Mundial, C.A.',
      proveedores: [FERRETERIA],
    })
    assert.equal(d.accion, 'advertir')
  })
})
