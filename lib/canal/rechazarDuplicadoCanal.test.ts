import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { crearSupabaseMemoria, type FilaMemoria } from '@/lib/telegram/supabaseMemoria.test-helper'
import {
  construirMensajeRechazoDuplicado,
  esRechazoDuplicado,
  puedeRechazarComoDuplicado,
  PREFIJO_RECHAZO_DUPLICADO,
  rechazarPendienteComoDuplicado,
  RechazoDuplicadoError,
} from './rechazarDuplicadoCanal'

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'

function fila(extra: FilaMemoria = {}): FilaMemoria {
  return {
    id: ID,
    canal: 'telegram',
    chat_id: '8684897057',
    chat_label: 'Neo',
    estado: 'extraido',
    purchase_invoice_id: null,
    mensaje_error: null,
    extracted: { invoice_number: '0001', supplier_name: 'Ferretería X', total_amount: 1500 },
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    ...extra,
  }
}

describe('construirMensajeRechazoDuplicado', () => {
  it('usa el motivo por defecto y el prefijo Duplicado:', () => {
    const m = construirMensajeRechazoDuplicado(null)
    assert.equal(m.startsWith(PREFIJO_RECHAZO_DUPLICADO), true)
    assert.match(m, /se tocó inventario/i)
  })

  it('conserva un motivo corto y recorta uno largo', () => {
    assert.equal(
      construirMensajeRechazoDuplicado('foto repetida de la 0001'),
      'Duplicado: foto repetida de la 0001',
    )
    const largo = construirMensajeRechazoDuplicado('x'.repeat(400))
    assert.equal(largo.length <= PREFIJO_RECHAZO_DUPLICADO.length + 1 + 280, true)
  })
})

describe('puedeRechazarComoDuplicado / esRechazoDuplicado', () => {
  it('permite extraído, error y OCR; no confirmado ni con compra', () => {
    assert.equal(puedeRechazarComoDuplicado({ estado: 'extraido' }), true)
    assert.equal(puedeRechazarComoDuplicado({ estado: 'error' }), true)
    assert.equal(puedeRechazarComoDuplicado({ estado: 'error_ocr' }), true)
    assert.equal(puedeRechazarComoDuplicado({ estado: 'confirmado' }), false)
    assert.equal(
      puedeRechazarComoDuplicado({ estado: 'extraido', purchase_invoice_id: 'pi-1' }),
      false,
    )
    assert.equal(puedeRechazarComoDuplicado({ estado: 'rechazado' }), false)
  })

  it('reconoce un rechazo ya marcado como duplicado', () => {
    assert.equal(
      esRechazoDuplicado({
        estado: 'rechazado',
        mensaje_error: 'Duplicado: documento ya cargado.',
      }),
      true,
    )
    assert.equal(esRechazoDuplicado({ estado: 'extraido', mensaje_error: 'Duplicado: x' }), false)
    assert.equal(esRechazoDuplicado({ estado: 'rechazado', mensaje_error: 'foto borrosa' }), false)
    assert.equal(esRechazoDuplicado({ estado: 'duplicado' }), true)
    assert.equal(puedeRechazarComoDuplicado({ estado: 'duplicado' }), false)
  })
})

describe('rechazarPendienteComoDuplicado', () => {
  it('marca extraído como rechazado, deja constancia y no toca compras ni stock', async () => {
    const { client, tablas } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila()],
      ci_facturas_historial_cambios: [],
      contabilidad_compras: [{ id: 'c1' }],
      inventario_stock: [{ id: 's1', cantidad: 10 }],
    })
    const r = await rechazarPendienteComoDuplicado(client, ID, {
      motivo: 'misma factura enviada dos veces',
      actor: 'luis@example.com',
      now: new Date('2026-12-11T12:00:00Z'),
    })
    assert.equal(r.yaExistia, false)
    assert.equal(r.pendiente.estado, 'rechazado')
    assert.match(String(r.pendiente.mensaje_error), /^Duplicado: misma factura/)
    assert.equal(tablas.ci_facturas_canal_pendientes[0].estado, 'rechazado')
    assert.equal(tablas.ci_facturas_canal_pendientes[0].purchase_invoice_id, null)
    assert.equal(tablas.contabilidad_compras.length, 1)
    assert.equal(tablas.inventario_stock[0].cantidad, 10)
    const historial = tablas.ci_facturas_historial_cambios
    assert.equal(historial.some((h) => h.campo === 'estado' && h.valor_nuevo === 'rechazado'), true)
    assert.equal(historial.some((h) => h.campo === 'motivo_rechazo'), true)
  })

  it('es idempotente si ya estaba rechazada', async () => {
    const { client, tablas } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [
        fila({
          estado: 'rechazado',
          mensaje_error: 'Duplicado: documento ya cargado. No se registró compra ni se tocó inventario.',
          updated_at: '2026-12-10T00:00:00Z',
        }),
      ],
      ci_facturas_historial_cambios: [],
    })
    const r = await rechazarPendienteComoDuplicado(client, ID, { motivo: 'otra vez' })
    assert.equal(r.yaExistia, true)
    assert.equal(r.pendiente.estado, 'rechazado')
    assert.equal(tablas.ci_facturas_historial_cambios.length, 0)
    assert.equal(tablas.ci_facturas_canal_pendientes[0].updated_at, '2026-12-10T00:00:00Z')
  })

  it('rechaza confirmar o una fila ya vinculada a compra', async () => {
    const confirmada = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila({ estado: 'confirmado', purchase_invoice_id: 'pi-1' })],
    })
    await assert.rejects(
      () => rechazarPendienteComoDuplicado(confirmada.client, ID),
      (e: unknown) => {
        assert.ok(e instanceof RechazoDuplicadoError)
        assert.equal(e.codigo, 'ya_confirmado')
        return true
      },
    )

    const vinculada = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila({ estado: 'extraido', purchase_invoice_id: 'pi-2' })],
    })
    await assert.rejects(
      () => rechazarPendienteComoDuplicado(vinculada.client, ID),
      (e: unknown) => {
        assert.ok(e instanceof RechazoDuplicadoError)
        assert.equal(e.codigo, 'ya_confirmado')
        return true
      },
    )
    assert.equal(vinculada.tablas.ci_facturas_canal_pendientes[0].estado, 'extraido')
  })

  it('404 si no existe', async () => {
    const { client } = crearSupabaseMemoria({ ci_facturas_canal_pendientes: [] })
    await assert.rejects(
      () => rechazarPendienteComoDuplicado(client, ID),
      (e: unknown) => e instanceof RechazoDuplicadoError && e.codigo === 'no_encontrado',
    )
  })

  it('solo actualiza la fila indicada', async () => {
    const otras = fila({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', estado: 'extraido' })
    const { client, tablas } = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila(), otras],
      ci_facturas_historial_cambios: [],
    })
    await rechazarPendienteComoDuplicado(client, ID)
    assert.equal(tablas.ci_facturas_canal_pendientes.find((f) => f.id === ID)?.estado, 'rechazado')
    assert.equal(
      tablas.ci_facturas_canal_pendientes.find((f) => f.id === otras.id)?.estado,
      'extraido',
    )
  })

  it('no llama tablas de compras ni inventario', async () => {
    const tocadas: string[] = []
    const inner = crearSupabaseMemoria({
      ci_facturas_canal_pendientes: [fila()],
      ci_facturas_historial_cambios: [],
    }).client
    const spy = {
      from(tabla: string) {
        tocadas.push(tabla)
        return inner.from(tabla)
      },
    } as unknown as SupabaseClient
    await rechazarPendienteComoDuplicado(spy, ID)
    assert.deepEqual(
      [...new Set(tocadas)].sort(),
      ['ci_facturas_canal_pendientes', 'ci_facturas_historial_cambios'],
    )
  })
})

describe('endpoint rechazar-duplicado', () => {
  const route = readFileSync(
    join(process.cwd(), 'app/api/facturas-canal/pendientes/[id]/rechazar-duplicado/route.ts'),
    'utf8',
  )
  const cola = readFileSync(
    join(process.cwd(), 'components/contabilidad/FacturasCanalClient.tsx'),
    'utf8',
  )
  const detalle = readFileSync(
    join(process.cwd(), 'components/contabilidad/ConfirmarCompraTelegramClient.tsx'),
    'utf8',
  )

  it('exige permiso de compra y no crea compras ni toca inventario', () => {
    assert.match(route, /requireAlgunPermisoWeb\(\['compra\.registrar', 'compra\.confirmar'\]\)/)
    assert.match(route, /rechazarPendienteComoDuplicado/)
    assert.equal(/confirmarCompraDesdeCanal|ingresoAlmacenDesdePendienteCanal|inv_stock_apply_delta/.test(route), false)
  })

  it('la cola y el detalle exponen el botón Rechazar duplicado', () => {
    assert.match(cola, /Rechazar duplicado/)
    assert.match(cola, /rechazarDuplicadoPendienteCanal/)
    assert.match(detalle, /Rechazar duplicado/)
    assert.match(detalle, /rechazarDuplicadoPendienteCanal/)
  })

  it('la cola filtra duplicados fuera de la bandeja de errores', () => {
    assert.match(cola, /bandeja/)
    assert.match(cola, /Duplicados/)
    assert.match(cola, /filaEnBandejaCanal/)
    const routePendientes = readFileSync(
      join(process.cwd(), 'app/api/facturas-canal/pendientes/route.ts'),
      'utf8',
    )
    assert.match(routePendientes, /'duplicado'/)
    assert.match(routePendientes, /'error_ocr'/)
  })
})
