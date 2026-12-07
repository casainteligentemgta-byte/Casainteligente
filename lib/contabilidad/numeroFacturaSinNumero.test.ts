import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  esNumeroFacturaVacio,
  esNumeroPropioSinNumero,
  generarNumeroPropioSinNumero,
  numeroFacturaRealONull,
  resolverNumeroFacturaCompra,
} from './numeroFacturaSinNumero'
import { extractedCoincideSinNumero } from './buscarCompraContablePorFactura'

const PENDIENTE = 'bf04603f-f124-4f3c-84c9-d038063a61d7'

describe('número propio para documentos sin número', () => {
  it('caso real: nota de la Tienda del Pintor del 01-12', () => {
    assert.equal(
      generarNumeroPropioSinNumero({ fecha: '2026-12-01', semilla: PENDIENTE, tipo: 'nota_entrega' }),
      'NE-20261201-BF04603F',
    )
  })

  it('factura sin número usa prefijo SN', () => {
    assert.equal(
      generarNumeroPropioSinNumero({ fecha: '2026-12-01T10:00:00', semilla: PENDIENTE, tipo: 'documento' }),
      'SN-20261201-BF04603F',
    )
  })

  it('es estable: mismo id y fecha => mismo número (reintentos)', () => {
    const a = resolverNumeroFacturaCompra('', { fecha: '2026-12-01', semilla: PENDIENTE })
    const b = resolverNumeroFacturaCompra('S/N', { fecha: '2026-12-01', semilla: PENDIENTE })
    assert.equal(a.numero, b.numero)
    assert.equal(a.generado, true)
  })

  it('ids distintos del mismo proveedor => números distintos', () => {
    const a = generarNumeroPropioSinNumero({ fecha: '2026-12-01', semilla: PENDIENTE })
    const b = generarNumeroPropioSinNumero({ fecha: '2026-12-01', semilla: '3de48bbf-eaa5-4f89-b56c-4c113c795bb1' })
    assert.notEqual(a, b)
  })

  it('sin semilla genera un sufijo al azar de 8 caracteres', () => {
    const n = generarNumeroPropioSinNumero({ fecha: '2026-12-01' })
    assert.match(n, /^NE-20261201-[A-Z0-9]{8}$/)
    assert.equal(esNumeroPropioSinNumero(n), true)
  })

  it('sin fecha usa el día de hoy (formato AAAAMMDD)', () => {
    assert.match(generarNumeroPropioSinNumero({ semilla: PENDIENTE }), /^NE-\d{8}-BF04603F$/)
  })

  it('vacío, null, S/N, SN, Si, 0 cuentan como sin número', () => {
    for (const v of [null, undefined, '', '  ', 'S/N', 's/n', 'SN', 'Si', '0', '000', 'NE-S/N']) {
      assert.equal(esNumeroFacturaVacio(v), true, String(v))
      assert.equal(resolverNumeroFacturaCompra(v, { fecha: '2026-12-01', semilla: PENDIENTE }).generado, true)
    }
  })

  it('números reales quedan igual (recortados)', () => {
    for (const v of ['00000247', '  00019238 ', 'A-123', '4553']) {
      const r = resolverNumeroFacturaCompra(v, { fecha: '2026-12-01', semilla: PENDIENTE })
      assert.equal(r.numero, v.trim())
      assert.equal(r.generado, false)
    }
  })

  it('nunca devuelve S/N', () => {
    const r = resolverNumeroFacturaCompra('S/N', { fecha: '2026-12-01', semilla: PENDIENTE })
    assert.notEqual(r.numero.toUpperCase(), 'S/N')
  })

  it('numeroFacturaRealONull trata el número propio como sin número', () => {
    assert.equal(numeroFacturaRealONull('NE-20261201-BF04603F'), null)
    assert.equal(numeroFacturaRealONull('S/N'), null)
    assert.equal(numeroFacturaRealONull('00000247'), '00000247')
  })
})

describe('duplicados sin número siguen funcionando con el número propio', () => {
  const base = {
    date: '2026-12-01',
    total_amount: 47.03,
    supplier_rif: 'J-30224690-3',
    supplier_name: 'TIENDA DEL PINTOR',
    invoice_number: 'NE-20261201-BF04603F',
  }
  const params = {
    invoice_number: '',
    supplier_rif: 'J-30224690-3',
    supplier_name: 'TIENDA DEL PINTOR',
    fecha: '2026-12-01',
    total: 47.03,
  }

  it('la misma nota reenviada se detecta aunque la confirmada ya tenga NE-…', () => {
    assert.equal(extractedCoincideSinNumero(base, params), true)
  })

  it('con número real en un lado no aplica', () => {
    assert.equal(extractedCoincideSinNumero({ ...base, invoice_number: '00000247' }, params), false)
  })
})

describe('caminos que insertan en compras_facturas ya no usan S/N', () => {
  const archivos = [
    'lib/almacen/registrarCompraInventario.ts',
    'lib/contabilidad/ingresoAlmacenAtomico.ts',
    'lib/contabilidad/registrarCompraDesdeIngresoManualFactura.ts',
  ]
  for (const f of archivos) {
    it(f, () => {
      const src = readFileSync(f, 'utf8')
      assert.match(src, /resolverNumeroFacturaCompra\(/)
      assert.doesNotMatch(src, /numero_factura: params\.numeroFactura\.trim\(\)\.slice\(0, 80\) \|\| 'S\/N'/)
      assert.doesNotMatch(src, /p_numero_factura: params\.numeroFactura\.trim\(\) \|\| 'S\/N'/)
    })
  }

  it('confirmarCompraDesdeCanal asigna el número propio con el id de la cola', () => {
    const src = readFileSync('lib/contabilidad/confirmarCompraDesdeCanal.ts', 'utf8')
    assert.match(src, /esNumeroFacturaVacio\(extracted\.invoice_number\)/)
    assert.match(src, /semilla: params\.pendingId/)
  })
})
