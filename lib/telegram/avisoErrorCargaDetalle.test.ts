import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  AVISO_FACTURA_NO_CARGADA,
  AVISO_RESERVADO,
  avisarErrorCargaFacturaCanal,
  chatTelegramValido,
  formatearFechaHoraCaracas,
  resetearAvisoErrorCargaFactura,
  textoAvisoErrorCargaDetallado,
} from './avisoErrorCargaFactura'
import { crearSupabaseMemoria, type FilaMemoria } from './supabaseMemoria.test-helper'

type Envio = { chatId: string; texto: string; extra?: Record<string, unknown> }

function fila(extra: FilaMemoria = {}): FilaMemoria {
  return {
    id: 'p1',
    canal: 'telegram',
    chat_id: '8684897057',
    estado: 'error',
    created_at: '2026-11-04T18:20:23.489Z',
    telegram_message_id: '4321',
    extracted: null,
    aviso_error_enviado_at: null,
    aviso_error_fallo: null,
    telegram_status_message_id: null,
    ...extra,
  }
}

describe('textoAvisoErrorCargaDetallado', () => {
  it('dice la fecha/hora de la foto en Caracas y pide reenviarla', () => {
    const t = textoAvisoErrorCargaDetallado('general', { fechaFoto: '2026-11-04T18:20:23.489Z' })
    assert.ok(t.startsWith(AVISO_FACTURA_NO_CARGADA))
    assert.match(t, /Foto recibida el 4 de noviembre a las 2:20 p\. m\. \(hora Caracas\)/)
    assert.match(t, /Responde con la foto de nuevo\./)
  })

  it('incluye el número si se leyó, pero no S/N', () => {
    const con = textoAvisoErrorCargaDetallado('general', {
      fechaFoto: '2026-11-04T18:20:23Z',
      invoiceNumber: '00009738',
    })
    assert.match(con, /Factura N\.º 00009738/)
    const sn = textoAvisoErrorCargaDetallado('general', {
      fechaFoto: '2026-11-04T18:20:23Z',
      invoiceNumber: 'S/N',
    })
    assert.doesNotMatch(sn, /N\.º/)
  })

  it('sin datos de la foto mantiene el texto corto', () => {
    assert.equal(textoAvisoErrorCargaDetallado('general', null), AVISO_FACTURA_NO_CARGADA)
  })
})

describe('formatearFechaHoraCaracas / chatTelegramValido', () => {
  it('convierte UTC a Caracas (UTC-4)', () => {
    assert.equal(formatearFechaHoraCaracas('2026-12-07T02:05:00Z'), '6 de diciembre a las 10:05 p. m.')
  })
  it('rechaza «desconocido», vacío y no numéricos', () => {
    assert.equal(chatTelegramValido('desconocido'), null)
    assert.equal(chatTelegramValido(''), null)
    assert.equal(chatTelegramValido('abc'), null)
    assert.equal(chatTelegramValido('8684897057'), '8684897057')
    assert.equal(chatTelegramValido(-100123), '-100123')
  })
})

describe('avisarErrorCargaFacturaCanal', () => {
  it('envía como respuesta a la foto y marca enviado solo tras el éxito', async () => {
    const { client, tablas } = crearSupabaseMemoria({ ci_facturas_canal_pendientes: [fila()] })
    const envios: Envio[] = []
    await avisarErrorCargaFacturaCanal({
      pendingId: 'p1',
      supabase: client,
      enviar: async (chatId, texto, extra) => {
        // Durante el envío todavía no está marcado como enviado (solo reservado).
        assert.equal(tablas.ci_facturas_canal_pendientes[0].aviso_error_enviado_at, null)
        assert.equal(tablas.ci_facturas_canal_pendientes[0].aviso_error_fallo, AVISO_RESERVADO)
        envios.push({ chatId, texto, extra: extra as Record<string, unknown> })
      },
    })
    assert.equal(envios.length, 1)
    assert.equal(envios[0].chatId, '8684897057')
    assert.match(envios[0].texto, /4 de noviembre a las 2:20 p\. m\./)
    assert.deepEqual(envios[0].extra?.reply_parameters, {
      message_id: 4321,
      allow_sending_without_reply: true,
    })
    const f = tablas.ci_facturas_canal_pendientes[0]
    assert.ok(f.aviso_error_enviado_at)
    assert.equal(f.aviso_error_fallo, null)
  })

  it('si Telegram falla (403) guarda el motivo y no reintenta', async () => {
    const { client, tablas } = crearSupabaseMemoria({ ci_facturas_canal_pendientes: [fila()] })
    let intentos = 0
    const enviar = async () => {
      intentos += 1
      throw new Error('Forbidden: bot was blocked by the user')
    }
    await avisarErrorCargaFacturaCanal({ pendingId: 'p1', supabase: client, enviar })
    const f = tablas.ci_facturas_canal_pendientes[0]
    assert.equal(f.aviso_error_enviado_at, null)
    assert.match(String(f.aviso_error_fallo), /blocked/)
    await avisarErrorCargaFacturaCanal({ pendingId: 'p1', supabase: client, enviar })
    assert.equal(intentos, 1)
  })

  it('no duplica si ya se avisó', async () => {
    const { client } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila({ aviso_error_enviado_at: '2026-11-05T00:00:00Z' })],
    })
    let intentos = 0
    await avisarErrorCargaFacturaCanal({
      pendingId: 'p1',
      supabase: client,
      enviar: async () => {
        intentos += 1
      },
    })
    assert.equal(intentos, 0)
  })

  it('dos llamadas a la vez: solo una envía', async () => {
    const { client } = crearSupabaseMemoria({ ci_facturas_canal_pendientes: [fila()] })
    let intentos = 0
    const enviar = async () => {
      intentos += 1
    }
    await Promise.all([
      avisarErrorCargaFacturaCanal({ pendingId: 'p1', supabase: client, enviar }),
      avisarErrorCargaFacturaCanal({ pendingId: 'p1', supabase: client, enviar }),
    ])
    assert.equal(intentos, 1)
  })

  it('chat «desconocido»: no envía y deja el motivo', async () => {
    const { client, tablas } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila({ chat_id: 'desconocido' })],
    })
    let intentos = 0
    await avisarErrorCargaFacturaCanal({
      pendingId: 'p1',
      supabase: client,
      enviar: async () => {
        intentos += 1
      },
    })
    assert.equal(intentos, 0)
    assert.equal(tablas.ci_facturas_canal_pendientes[0].aviso_error_fallo, 'sin chat de Telegram válido')
  })

  it('sin la migración 414 sigue funcionando (reclamo anterior)', async () => {
    const { client, tablas } = crearSupabaseMemoria(
      { ci_facturas_canal_pendientes: [fila({ aviso_error_fallo: undefined })] },
      { columnasFaltantes: ['aviso_error_fallo'] },
    )
    let intentos = 0
    await avisarErrorCargaFacturaCanal({
      pendingId: 'p1',
      supabase: client,
      enviar: async () => {
        intentos += 1
      },
    })
    assert.equal(intentos, 1)
    assert.ok(tablas.ci_facturas_canal_pendientes[0].aviso_error_enviado_at)
  })

  it('«Reprocesar» borra enviado y fallo', async () => {
    const { client, tablas } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [
        fila({ aviso_error_enviado_at: '2026-11-05T00:00:00Z', aviso_error_fallo: 'x' }),
      ],
    })
    await resetearAvisoErrorCargaFactura(client, 'p1')
    assert.equal(tablas.ci_facturas_canal_pendientes[0].aviso_error_enviado_at, null)
    assert.equal(tablas.ci_facturas_canal_pendientes[0].aviso_error_fallo, null)
  })
})
