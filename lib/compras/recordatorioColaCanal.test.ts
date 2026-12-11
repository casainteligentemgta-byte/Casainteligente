import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { crearSupabaseMemoria, type FilaMemoria } from '@/lib/telegram/supabaseMemoria.test-helper'
import {
  construirMensajeRecordatorioCola,
  DIAS_DESTACAR_SIN_CONFIRMAR,
  esPendienteColaConfirmar,
  enviarRecordatorioColaCanal,
  itemDesdeFilaCola,
  resumirColaCanal,
  type FilaColaCanal,
} from './recordatorioColaCanal'

const AHORA = new Date('2026-12-11T12:10:00Z')

function fila(id: string, horasAtras: number, extra: Partial<FilaColaCanal> = {}): FilaColaCanal {
  const iso = new Date(AHORA.getTime() - horasAtras * 3600_000).toISOString()
  return {
    id,
    estado: 'extraido',
    chat_id: '8684897057',
    chat_label: 'Neo',
    purchase_invoice_id: null,
    created_at: iso,
    extracted: { invoice_number: id, supplier_name: 'Ferretería X', total_amount: 1000, moneda: 'VES' },
    ...extra,
  }
}

describe('esPendienteColaConfirmar', () => {
  it('solo extraído sin compra vinculada', () => {
    assert.equal(esPendienteColaConfirmar({ estado: 'extraido' }), true)
    assert.equal(esPendienteColaConfirmar({ estado: 'extraido', purchase_invoice_id: 'pi-1' }), false)
    assert.equal(esPendienteColaConfirmar({ estado: 'error' }), false)
    assert.equal(esPendienteColaConfirmar({ estado: 'confirmado' }), false)
    assert.equal(esPendienteColaConfirmar({ estado: 'rechazado' }), false)
  })
})

describe('resumirColaCanal', () => {
  it('cuenta, suma montos por moneda y destaca los de más de 2 días', () => {
    const r = resumirColaCanal(
      [
        fila('vieja', 50, { extracted: { invoice_number: 'V1', total_amount: 1500, moneda: 'VES', supplier_name: 'A' } }),
        fila('usd', 60, { extracted: { invoice_number: 'U1', total_amount: 20, moneda: 'USD', supplier_name: 'B' } }),
        fila('nueva', 5, { extracted: { invoice_number: 'N1', total_amount: 200, moneda: 'VES', supplier_name: 'C' } }),
        fila('sin', 10, { extracted: { invoice_number: 'S1', supplier_name: 'D' } }),
        fila('confirmada', 80, { estado: 'confirmado', purchase_invoice_id: 'pi' }),
      ],
      AHORA,
    )
    assert.equal(r.total, 4)
    assert.equal(r.destacados.length, 2)
    assert.equal(r.recientes.length, 2)
    assert.equal(r.montoBs, 1700)
    assert.equal(r.montoUsd, 20)
    assert.equal(r.sinMonto, 1)
    assert.equal(DIAS_DESTACAR_SIN_CONFIRMAR, 2)
    assert.deepEqual(r.destacados.map((x) => x.id).sort(), ['usd', 'vieja'])
  })

  it('ignora filas sin id o que no están extraídas', () => {
    const r = resumirColaCanal(
      [
        { estado: 'extraido', created_at: AHORA.toISOString() },
        fila('ok', 1),
      ],
      AHORA,
    )
    assert.equal(r.total, 1)
    assert.equal(r.items[0].id, 'ok')
  })
})

describe('itemDesdeFilaCola', () => {
  it('marca destacado a las de 48 h o más', () => {
    const a = itemDesdeFilaCola(fila('a', 47.9), AHORA)
    const b = itemDesdeFilaCola(fila('b', 48), AHORA)
    assert.equal(a?.destacado, false)
    assert.equal(b?.destacado, true)
  })
})

describe('construirMensajeRecordatorioCola', () => {
  it('null si la cola está vacía', () => {
    assert.equal(construirMensajeRecordatorioCola(resumirColaCanal([], AHORA)), null)
  })

  it('resume cantidad, monto y destaca los viejos', () => {
    const r = resumirColaCanal(
      [
        fila('vieja', 72, { extracted: { invoice_number: '0009', total_amount: 1500, moneda: 'VES', supplier_name: 'Pinturas' } }),
        fila('nueva', 3, { extracted: { invoice_number: '0010', total_amount: 80, moneda: 'USD', supplier_name: 'Cables' } }),
      ],
      AHORA,
    )
    const msg = construirMensajeRecordatorioCola(r, 'https://casainteligente.company')
    assert.ok(msg)
    assert.match(msg, /2 documentos pendientes de confirmar/)
    assert.match(msg, /1\.500,00 Bs/)
    assert.match(msg, /80,00 USD/)
    assert.match(msg, /más de 2 días/)
    assert.match(msg, /0009/)
    assert.match(msg, /menos de 2 días/)
    assert.match(msg, /contabilidad\/compras\/canal/)
    assert.match(msg, /contabilidad\/compras\/telegram\/vieja/)
  })
})

describe('enviarRecordatorioColaCanal', () => {
  const admins: FilaMemoria[] = [
    { nombre: 'Luis', telegram_id: 111, rol: 'Administrador', activo: true },
    { nombre: 'Otro', telegram_id: 222, rol: 'Comprador', activo: true },
  ]

  it('no envía si la cola está vacía', async () => {
    const { client } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila('c', 2, { estado: 'confirmado', purchase_invoice_id: 'pi' }) as FilaMemoria],
      ci_usuarios_sistema_telegram: admins,
    })
    let n = 0
    const r = await enviarRecordatorioColaCanal(client, { ahora: AHORA, enviar: async () => { n += 1 } })
    assert.equal(r.enviado, false)
    assert.equal(r.razon, 'cola_vacia')
    assert.equal(n, 0)
  })

  it('envía a administradores con el resumen y el contexto de log', async () => {
    const { client } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila('a', 60) as FilaMemoria, fila('b', 3) as FilaMemoria],
      ci_usuarios_sistema_telegram: admins,
    })
    const envios: Array<{ chatId: string; texto: string; ctx?: string }> = []
    const r = await enviarRecordatorioColaCanal(client, {
      ahora: AHORA,
      enviar: async (chatId, texto, extra) => {
        envios.push({ chatId, texto, ctx: extra?.contextoLogEspejo })
      },
    })
    assert.equal(r.enviado, true)
    assert.deepEqual(envios.map((e) => e.chatId), ['111'])
    assert.match(envios[0].texto, /Cola del canal/)
    assert.match(envios[0].texto, /más de 2 días/)
    assert.equal(envios[0].ctx, '[Recordatorio diario · cola del canal]')
    assert.equal(r.resumen.total, 2)
    assert.equal(r.resumen.destacados.length, 1)
  })
})

describe('cron vercel', () => {
  it('el recordatorio diario está programado a las 08:10 Caracas', () => {
    const raw = readFileSync(join(process.cwd(), 'vercel.json'), 'utf8')
    const conf = JSON.parse(raw) as { crons: Array<{ path: string; schedule: string }> }
    const job = conf.crons.find((c) => c.path === '/api/cron/recordatorio-cola-canal')
    assert.ok(job, 'falta el cron en vercel.json')
    assert.equal(job?.schedule, '10 12 * * *')
  })
})
