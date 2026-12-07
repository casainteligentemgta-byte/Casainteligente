import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  clasificarFilasCanal,
  construirMensajeAuditoriaCanal,
  enviarAuditoriaCanalDiaria,
  estadoAvisoComprador,
  hayAlgoQueReportar,
  recopilarAuditoriaCanal,
  type FilaCanalAuditoria,
} from './auditoriaCanalDiaria'
import { crearSupabaseMemoria, type FilaMemoria } from '@/lib/telegram/supabaseMemoria.test-helper'

const AHORA = new Date('2026-12-07T12:00:00Z')

function f(id: string, estado: string, horasAtras: number, extra: Partial<FilaCanalAuditoria> = {}): FilaCanalAuditoria {
  const iso = new Date(AHORA.getTime() - horasAtras * 3600_000).toISOString()
  return {
    id,
    estado,
    canal: 'telegram',
    chat_id: '8684897057',
    chat_label: 'Neo',
    created_at: iso,
    updated_at: iso,
    extracted: { invoice_number: '0001' },
    ...extra,
  }
}

describe('clasificarFilasCanal', () => {
  it('atascadas: pendiente/extraído/error con más de 24 h; no confirmadas ni rechazadas', () => {
    const r = clasificarFilasCanal(
      [
        f('a', 'extraido', 30),
        f('b', 'pendiente', 10),
        f('c', 'error', 50),
        f('d', 'confirmado', 80),
        f('e', 'rechazado', 80),
        f('g', 'procesando', 26),
      ],
      AHORA,
    )
    assert.deepEqual(r.atascadas.map((x) => x.id), ['c', 'a', 'g'])
  })

  it('errores nuevos (24 h) con estado del aviso al comprador', () => {
    const r = clasificarFilasCanal(
      [
        f('n1', 'error', 2, { aviso_error_enviado_at: '2026-12-07T10:00:00Z' }),
        f('n2', 'error', 3, { aviso_error_fallo: 'Forbidden: bot was blocked by the user' }),
        f('n3', 'error', 4),
        f('viejo', 'error', 72),
      ],
      AHORA,
    )
    const porId = Object.fromEntries(r.erroresNuevos.map((x) => [x.id, x.aviso]))
    assert.deepEqual(porId, { n1: 'enviado', n2: 'fallo', n3: 'sin_aviso' })
  })

  it('sin número: S/N o vacío en filas leídas recientes; ignora rechazadas', () => {
    const r = clasificarFilasCanal(
      [
        f('s1', 'confirmado', 5, { extracted: { invoice_number: 'S/N' } }),
        f('s2', 'extraido', 5, { extracted: { invoice_number: '' } }),
        f('s3', 'rechazado', 5, { extracted: { invoice_number: 'SN' } }),
        f('s4', 'recibido', 1, { extracted: null }),
        f('s5', 'confirmado', 5, { extracted: { invoice_number: '123' } }),
      ],
      AHORA,
    )
    assert.deepEqual(r.sinNumero.map((x) => x.id).sort(), ['s1', 's2'])
  })
})

describe('estadoAvisoComprador', () => {
  it('reserva interna sin envío cuenta como fallo', () => {
    assert.equal(estadoAvisoComprador({ aviso_error_fallo: '__reservado__' }), 'fallo')
    assert.equal(estadoAvisoComprador({ aviso_error_enviado_at: 'x', aviso_error_fallo: '__reservado__' }), 'enviado')
  })
})

describe('enviarAuditoriaCanalDiaria', () => {
  const admins: FilaMemoria[] = [
    { nombre: 'Luis', telegram_id: 111, rol: 'Administrador', activo: true },
    { nombre: 'Otro', telegram_id: 222, rol: 'Comprador', activo: true },
  ]

  it('no envía si no hay nada que reportar', async () => {
    const { client } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [f('d', 'confirmado', 2) as unknown as FilaMemoria],
      ci_facturas_canal_eliminadas: [],
      ci_usuarios_sistema_telegram: admins,
    })
    let n = 0
    const r = await enviarAuditoriaCanalDiaria(client, { ahora: AHORA, enviar: async () => { n += 1 } })
    assert.equal(r.enviado, false)
    assert.equal(r.razon, 'nada_que_reportar')
    assert.equal(n, 0)
  })

  it('envía a los administradores activos con borrados de la papelera', async () => {
    const { client } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [f('a', 'extraido', 30) as unknown as FilaMemoria],
      ci_facturas_canal_eliminadas: [
        {
          pendiente_id: 'x1',
          chat_label: 'Neo',
          estado: 'error',
          invoice_number: null,
          supplier_name: 'Pintor',
          borrado_at: new Date(AHORA.getTime() - 3600_000).toISOString(),
          borrado_por: 'luis',
        },
      ],
      ci_usuarios_sistema_telegram: admins,
    })
    const envios: Array<{ chatId: string; texto: string; ctx?: string }> = []
    const r = await enviarAuditoriaCanalDiaria(client, {
      ahora: AHORA,
      enviar: async (chatId, texto, extra) => {
        envios.push({ chatId, texto, ctx: extra?.contextoLogEspejo })
      },
    })
    assert.equal(r.enviado, true)
    assert.deepEqual(envios.map((e) => e.chatId), ['111'])
    assert.match(envios[0].texto, /Atascadas/)
    assert.match(envios[0].texto, /Borradas con la papelera/)
    assert.match(envios[0].texto, /Pintor/)
    assert.equal(envios[0].ctx, '[Auditoría diaria · canal de facturas]')
  })

  it('sin la tabla de eliminadas lo indica y sigue', async () => {
    const { client } = crearSupabaseMemoria(
      {
        ci_facturas_canal_pendientes: [f('a', 'error', 30) as unknown as FilaMemoria],
        ci_usuarios_sistema_telegram: admins,
      },
      { tablasFaltantes: ['ci_facturas_canal_eliminadas'] },
    )
    const r = await recopilarAuditoriaCanal(client, AHORA)
    assert.equal(hayAlgoQueReportar(r), true)
    assert.match(r.notas.join(' '), /migración 414/)
    assert.match(construirMensajeAuditoriaCanal(r), /falta la migración 414/)
  })
})
