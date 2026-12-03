import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  compararMaterialesFacturaRecepcion,
  resumenComparacionMateriales,
  similitudMaterial,
} from './compararMaterialesFacturaRecepcion'

// Datos reales de producción (02-12-2026): emergencia «Si» del Pintor en Rancho Flamboyant.
const EMG_SI = [
  { descripcion: 'Clavos de concreto 2.5', cantidad: 1 },
  { descripcion: 'Clavos de concreto 2.5', cantidad: 1 },
]
const F_284 = [
  { descripcion: 'MANGUERA : P/NIVEL MTS', cantidad: 16 },
  { descripcion: 'GUANTE : TELA C/PEPITA NEGRO 1 UND', cantidad: 48 },
  { descripcion: '"CLAVOACERO : 2-1/2"" 1 UND"', cantidad: 2 },
]
const F_227 = [
  { descripcion: 'CLAVOACERO: P/CONCRETO 2-5"" 1 UND', cantidad: 1 },
  { descripcion: 'CLAVOACERO: P/CONCRETO 2"" 1 UND', cantidad: 1 },
  { descripcion: 'DISCOCORTES: FINO STRUGGER 7"" 1 UND', cantidad: 1 },
]

describe('compararMaterialesFacturaRecepcion', () => {
  it('Pintor 00000284 vs emergencia «Si»: ninguna coincidencia (falsa alarma)', () => {
    const c = compararMaterialesFacturaRecepcion(F_284, EMG_SI)
    assert.equal(c.nivel, 'ninguna')
    assert.equal(c.coincidencias.length, 0)
    assert.equal(c.soloFactura.length, 3)
    assert.match(resumenComparacionMateriales(c, EMG_SI.length), /Ningún material/)
  })

  it('Pintor 00000227 vs emergencia «Si»: los clavos de concreto coinciden', () => {
    const c = compararMaterialesFacturaRecepcion(F_227, EMG_SI)
    assert.notEqual(c.nivel, 'ninguna')
    assert.ok(c.coincidencias.length >= 1)
    assert.match(c.coincidencias[0].factura, /CONCRETO/)
  })

  it('misma mercancía con otra redacción → alta', () => {
    const c = compararMaterialesFacturaRecepcion(
      [
        { descripcion: 'ADAPTADOR PVC AF MACHO 1 1/2 PEGA', cantidad: 1 },
        { descripcion: 'CODO PVC AF 1.1/2" X 90 PEGA', cantidad: 2 },
      ],
      [
        { descripcion: 'Adaptador pvc af macho 1,1/2" pega', cantidad: 2 },
        { descripcion: 'Codo PVC AF 1.1/2" pega', cantidad: 2 },
      ],
    )
    assert.equal(c.nivel, 'alta')
    assert.equal(c.coincidencias.length, 2)
    const adaptador = c.coincidencias.find((x) => /ADAPTADOR/.test(x.factura))
    assert.equal(adaptador?.cantidadFactura, 1)
    assert.equal(adaptador?.cantidadRecepcion, 2, 'deja ver la diferencia de cantidad')
  })

  it('solo números en común no cuentan como coincidencia', () => {
    assert.equal(similitudMaterial('Tubo 2"', 'Codo 2"'), 0)
  })

  it('cada línea se empareja una sola vez', () => {
    const c = compararMaterialesFacturaRecepcion(
      [{ descripcion: 'Cemento gris 42.5 kg', cantidad: 10 }],
      [
        { descripcion: 'Cemento gris', cantidad: 5 },
        { descripcion: 'Cemento gris', cantidad: 5 },
      ],
    )
    assert.equal(c.coincidencias.length, 1)
    assert.equal(c.soloRecepcion.length, 1)
    assert.equal(c.nivel, 'parcial')
  })
})
