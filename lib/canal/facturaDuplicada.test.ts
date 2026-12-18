import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ESTADO_FACTURA_DUPLICADA,
  MENSAJE_FACTURA_DUPLICADA,
  esErrorFacturaDuplicada,
  marcarPendienteDuplicado,
} from './facturaDuplicada'

describe('esErrorFacturaDuplicada', () => {
  it('reconoce la violación de índice único (23505)', () => {
    assert.equal(esErrorFacturaDuplicada({ code: '23505' }), true)
  })

  it('ignora otros errores y la ausencia de error', () => {
    assert.equal(esErrorFacturaDuplicada({ code: '23503' }), false)
    assert.equal(esErrorFacturaDuplicada({}), false)
    assert.equal(esErrorFacturaDuplicada(null), false)
    assert.equal(esErrorFacturaDuplicada(undefined), false)
  })
})

describe('marcarPendienteDuplicado', () => {
  it('cierra la carga con estado duplicado, no error', async () => {
    const llamadas: { tabla?: string; payload?: Record<string, unknown>; eq?: [string, unknown] } = {}
    const fake = {
      from(tabla: string) {
        llamadas.tabla = tabla
        return {
          update(payload: Record<string, unknown>) {
            llamadas.payload = payload
            return {
              eq(columna: string, valor: unknown) {
                llamadas.eq = [columna, valor]
                return Promise.resolve({ error: null })
              },
            }
          },
        }
      },
    } as unknown as SupabaseClient

    await marcarPendienteDuplicado(fake, 'pend-1')

    assert.equal(llamadas.tabla, 'ci_facturas_canal_pendientes')
    assert.equal(llamadas.payload?.estado, ESTADO_FACTURA_DUPLICADA)
    assert.equal(llamadas.payload?.estado, 'duplicado')
    assert.equal(llamadas.payload?.mensaje_error, MENSAJE_FACTURA_DUPLICADA)
    assert.equal(llamadas.payload && 'extracted' in llamadas.payload, false)
    assert.deepEqual(llamadas.eq, ['id', 'pend-1'])
  })

  it('si el CHECK aún no admite duplicado, cae a error con el mismo motivo', async () => {
    const payloads: Record<string, unknown>[] = []
    const fake = {
      from() {
        return {
          update(payload: Record<string, unknown>) {
            payloads.push(payload)
            return {
              eq() {
                if (payload.estado === 'duplicado') {
                  return Promise.resolve({
                    error: { message: 'violates check constraint "ci_facturas_canal_pendientes_estado_check"' },
                  })
                }
                return Promise.resolve({ error: null })
              },
            }
          },
        }
      },
    } as unknown as SupabaseClient

    await marcarPendienteDuplicado(fake, 'pend-2', { mensaje: 'Documento duplicado' })
    assert.equal(payloads[0]?.estado, 'duplicado')
    assert.equal(payloads[1]?.estado, 'error')
    assert.equal(payloads[1]?.mensaje_error, 'Documento duplicado')
  })
})
