import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { avisarRechazoAlComprador, textoAvisoRechazoComprador } from './avisoRechazoComprador'
import { copiaFilaCanalEliminada, registrarFilaCanalEliminada } from './filasCanalEliminadas'
import { crearSupabaseMemoria, type FilaMemoria } from '@/lib/telegram/supabaseMemoria.test-helper'

function fila(extra: FilaMemoria = {}): FilaMemoria {
  return {
    id: 'p1',
    canal: 'telegram',
    chat_id: '8684897057',
    chat_label: 'Neo',
    estado: 'rechazado',
    created_at: '2026-11-04T18:20:23Z',
    telegram_message_id: '77',
    extracted: { invoice_number: '00009738' },
    aviso_rechazo_enviado_at: null,
    aviso_rechazo_fallo: null,
    ...extra,
  }
}

describe('textoAvisoRechazoComprador', () => {
  it('incluye fecha Caracas, número y motivo', () => {
    const t = textoAvisoRechazoComprador({
      fechaFoto: '2026-11-04T18:20:23Z',
      invoiceNumber: '00009738',
      motivo: 'foto <borrosa>',
    })
    assert.match(t, /4 de noviembre a las 2:20 p\. m\. \(hora Caracas\)/)
    assert.match(t, /N\.º 00009738/)
    assert.match(t, /Motivo: foto &lt;borrosa&gt;/)
    assert.match(t, /responde con la foto de nuevo/)
  })
})

describe('avisarRechazoAlComprador', () => {
  it('avisa al remitente como respuesta a su foto y registra la hora', async () => {
    const { client, tablas } = crearSupabaseMemoria({ ci_facturas_canal_pendientes: [fila()] })
    const envios: Array<{ chatId: string; extra?: Record<string, unknown> }> = []
    const r = await avisarRechazoAlComprador(client, 'p1', {
      motivo: 'duplicada',
      enviar: async (chatId, _t, extra) => {
        envios.push({ chatId, extra: extra as Record<string, unknown> })
      },
    })
    assert.equal(r.estado, 'enviado')
    assert.equal(envios[0].chatId, '8684897057')
    assert.deepEqual(envios[0].extra?.reply_parameters, { message_id: 77, allow_sending_without_reply: true })
    assert.ok(tablas.ci_facturas_canal_pendientes[0].aviso_rechazo_enviado_at)
  })

  it('chat «desconocido»: no envía', async () => {
    const { client, tablas } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila({ chat_id: 'desconocido' })],
    })
    let n = 0
    const r = await avisarRechazoAlComprador(client, 'p1', { enviar: async () => { n += 1 } })
    assert.equal(r.estado, 'omitido')
    assert.equal(n, 0)
    assert.equal(tablas.ci_facturas_canal_pendientes[0].aviso_rechazo_fallo, 'sin chat de Telegram válido')
  })

  it('si Telegram falla guarda el motivo', async () => {
    const { client, tablas } = crearSupabaseMemoria({ ci_facturas_canal_pendientes: [fila()] })
    const r = await avisarRechazoAlComprador(client, 'p1', {
      enviar: async () => {
        throw new Error('Forbidden: bot was blocked by the user')
      },
    })
    assert.equal(r.estado, 'fallo')
    assert.match(String(tablas.ci_facturas_canal_pendientes[0].aviso_rechazo_fallo), /blocked/)
    assert.equal(tablas.ci_facturas_canal_pendientes[0].aviso_rechazo_enviado_at, null)
  })

  it('no repite si ya se avisó', async () => {
    const { client } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila({ aviso_rechazo_enviado_at: '2026-12-01T00:00:00Z' })],
    })
    let n = 0
    const r = await avisarRechazoAlComprador(client, 'p1', { enviar: async () => { n += 1 } })
    assert.equal(r.estado, 'ya_avisado')
    assert.equal(n, 0)
  })

  it('sin migración 414 igual envía', async () => {
    const { client } = crearSupabaseMemoria(
      { ci_facturas_canal_pendientes: [fila()] },
      { columnasFaltantes: ['aviso_rechazo_enviado_at', 'aviso_rechazo_fallo'] },
    )
    let n = 0
    const r = await avisarRechazoAlComprador(client, 'p1', { enviar: async () => { n += 1 } })
    assert.equal(r.estado, 'enviado')
    assert.equal(n, 1)
  })
})

describe('filasCanalEliminadas', () => {
  const filaBorrada = {
    id: 'b1',
    canal: 'telegram',
    chat_id: '1',
    chat_label: 'Neo',
    estado: 'error',
    proyecto_id: null,
    extracted: { invoice_number: 'S/N', supplier_name: 'Pintor' },
    mensaje_error: 'Gateway Timeout',
    document_storage_path: 'telegram-pending/b1/a.jpg',
    document_parts: [],
    created_at: '2026-11-04T18:20:23Z',
  }

  it('copia los datos mínimos', () => {
    const c = copiaFilaCanalEliminada(filaBorrada, { borradoPor: 'luis@x' })
    assert.equal(c.pendiente_id, 'b1')
    assert.equal(c.invoice_number, 'S/N')
    assert.equal(c.supplier_name, 'Pintor')
    assert.equal(c.borrado_por, 'luis@x')
  })

  it('registra el borrado; si falta la tabla no lanza', async () => {
    const ok = crearSupabaseMemoria({ ci_facturas_canal_eliminadas: [] })
    assert.equal(await registrarFilaCanalEliminada(ok.client, filaBorrada), true)
    assert.equal(ok.tablas.ci_facturas_canal_eliminadas.length, 1)
    const falta = crearSupabaseMemoria({}, { tablasFaltantes: ['ci_facturas_canal_eliminadas'] })
    assert.equal(await registrarFilaCanalEliminada(falta.client, filaBorrada), false)
  })
})
