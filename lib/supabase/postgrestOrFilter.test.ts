import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  escapeIlikeLiteral,
  filtroOrIlike,
  patronIlikeOr,
  quotePostgrestOrValue,
  MENSAJE_ERROR_BUSQUEDA_MATERIAL,
} from './postgrestOrFilter'

const TERMINO_REAL = 'Adaptador pvc af macho 1,1/2" pega'

describe('escapeIlikeLiteral', () => {
  it('escapa %, _ , \\ y * como literales', () => {
    assert.equal(escapeIlikeLiteral('100%'), '100\\%')
    assert.equal(escapeIlikeLiteral('a_b'), 'a\\_b')
    assert.equal(escapeIlikeLiteral('foo\\bar'), 'foo\\\\bar')
    assert.equal(escapeIlikeLiteral('a*b'), 'a\\*b')
  })

  it('deja intacto un nombre de material habitual', () => {
    assert.equal(escapeIlikeLiteral(TERMINO_REAL), TERMINO_REAL)
  })
})

describe('quotePostgrestOrValue', () => {
  it('envuelve en comillas y escapa \\ y "', () => {
    assert.equal(quotePostgrestOrValue('hola'), '"hola"')
    assert.equal(quotePostgrestOrValue('1,1/2"'), '"1,1/2\\""')
    assert.equal(quotePostgrestOrValue('a\\b'), '"a\\\\b"')
  })
})

describe('patronIlikeOr', () => {
  it('cita el término real que rompía la búsqueda del bot (coma y comillas)', () => {
    const patron = patronIlikeOr(TERMINO_REAL)
    assert.equal(patron, '"%Adaptador pvc af macho 1,1/2\\" pega%"')
    assert.equal(patron.startsWith('"'), true)
    assert.equal(patron.endsWith('"'), true)
    // El valor citado no deja la coma ni las comillas sueltas en el filtro.
    assert.equal(patron.includes(','), true)
    assert.match(patron, /\\"/)
  })

  it('protege paréntesis, espacios y barra', () => {
    assert.equal(patronIlikeOr('tubo (pvc) 1/2'), '"%tubo (pvc) 1/2%"')
  })

  it('en prefijo el comodín % va solo al final', () => {
    assert.equal(patronIlikeOr('Cem', 'prefijo'), '"Cem%"')
    assert.equal(patronIlikeOr(TERMINO_REAL, 'prefijo'), '"Adaptador pvc af macho 1,1/2\\" pega%"')
  })

  it('trata %, _ y * del usuario como literales (y luego cita)', () => {
    assert.equal(patronIlikeOr('100%'), '"%100\\\\%%"')
    assert.equal(patronIlikeOr('a_b'), '"%a\\\\_b%"')
    assert.equal(patronIlikeOr('a*b'), '"%a\\\\*b%"')
  })

  it('devuelve vacío si solo hay espacios', () => {
    assert.equal(patronIlikeOr('   '), '')
    assert.equal(patronIlikeOr(''), '')
  })
})

describe('filtroOrIlike', () => {
  it('arma name + sap_code con el término que devolvía HTTP 400', () => {
    const filtro = filtroOrIlike(['name', 'sap_code'], TERMINO_REAL)
    assert.equal(
      filtro,
      'name.ilike."%Adaptador pvc af macho 1,1/2\\" pega%",sap_code.ilike."%Adaptador pvc af macho 1,1/2\\" pega%"',
    )
    // Cada valor va entre comillas: la coma de 1,1/2 queda dentro, no parte el .or().
    assert.equal(filtro.includes('ilike."%Adaptador pvc af macho 1,1/2\\" pega%"'), true)
  })

  it('arma prefijo para la búsqueda por letras del bot', () => {
    assert.equal(
      filtroOrIlike(['name', 'sap_code'], 'ce', 'prefijo'),
      'name.ilike."ce%",sap_code.ilike."ce%"',
    )
  })

  it('acepta otros términos delicados', () => {
    assert.equal(
      filtroOrIlike(['nombre', 'marca', 'modelo'], '3/8" (negro)'),
      'nombre.ilike."%3/8\\" (negro)%",marca.ilike."%3/8\\" (negro)%",modelo.ilike."%3/8\\" (negro)%"',
    )
  })

  it('no arma filtro si el término o las columnas están vacíos', () => {
    assert.equal(filtroOrIlike(['name'], '  '), '')
    assert.equal(filtroOrIlike([], 'cemento'), '')
  })
})

describe('MENSAJE_ERROR_BUSQUEDA_MATERIAL', () => {
  it('es un aviso claro, sin el error técnico de PostgREST', () => {
    assert.match(MENSAJE_ERROR_BUSQUEDA_MATERIAL, /No pude buscar ese material/)
    assert.equal(MENSAJE_ERROR_BUSQUEDA_MATERIAL.includes('PGRST'), false)
    assert.equal(MENSAJE_ERROR_BUSQUEDA_MATERIAL.includes('ilike'), false)
  })
})
