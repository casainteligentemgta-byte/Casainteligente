import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CALLBACK_PAGAR_CREDITO,
  TEXTO_BOTON_REGISTRAR_PAGO_CREDITO,
  tecladoRecordatorioCredito,
  type CreditoAbierto,
} from '@/lib/contabilidad/creditoPagos';
import {
  claveFacturaDiaRecordatorio,
  creditosParaRecordarHoy,
  decisionTrasInsertarRecordatorio,
  destinatariosUnicosRecordatorio,
  mensajeRecordatorioCredito,
  normalizarChatIdRecordatorio,
  prepararEnviosRecordatorioCredito,
  reclamarRecordatorioFacturaDia,
} from '@/lib/contabilidad/creditoRecordatorios';

function credito(partial: Partial<CreditoAbierto> = {}): CreditoAbierto {
  return {
    purchaseInvoiceId: '11111111-1111-4111-8111-111111111111',
    contabilidadCompraId: null,
    proveedor: 'SMART electric',
    numeroFactura: '99',
    entidadId: 'e1',
    entidadNombre: 'Tecnología',
    proyectoId: null,
    fechaVencimiento: '2026-11-11',
    diasCredito: 7,
    totalUsd: 100,
    pagadoUsd: 0,
    saldoUsd: 100,
    diasHasta: -1,
    estado: 'vencido',
    ...partial,
  };
}

describe('teclado Registrar pago del recordatorio', () => {
  it('usa el callback del flujo Telegram cr:p:{uuid}', () => {
    const c = credito();
    const kb = tecladoRecordatorioCredito(c);
    assert.equal(kb.inline_keyboard[0][0].text, 'Registrar pago');
    assert.equal(kb.inline_keyboard[0][0].text, TEXTO_BOTON_REGISTRAR_PAGO_CREDITO);
    assert.equal(
      kb.inline_keyboard[0][0].callback_data,
      `${CALLBACK_PAGAR_CREDITO}${c.purchaseInvoiceId}`,
    );
    assert.match(kb.inline_keyboard[0][0].callback_data, /^cr:p:[0-9a-f-]{36}$/i);
  });

  it('el texto del aviso invita a pulsar Registrar pago', () => {
    const html = mensajeRecordatorioCredito(credito({ diasHasta: -2 }), 'vencido');
    assert.match(html, /Crédito vencido/);
    assert.match(html, /Registrar pago/);
    assert.match(html, /SMART electric/);
  });
});

describe('idempotencia diaria por factura + fecha Caracas', () => {
  it('normaliza chat_id numérico y descarta vacíos o cero', () => {
    assert.equal(normalizarChatIdRecordatorio(' 8684897057 '), '8684897057');
    assert.equal(normalizarChatIdRecordatorio(8684897057), '8684897057');
    assert.equal(normalizarChatIdRecordatorio('8684897057.0'), '8684897057');
    assert.equal(normalizarChatIdRecordatorio(''), '');
    assert.equal(normalizarChatIdRecordatorio(0), '');
    assert.equal(normalizarChatIdRecordatorio(null), '');
  });

  it('la clave diaria no incluye tipo ni chat', () => {
    assert.equal(
      claveFacturaDiaRecordatorio('  abc  ', '2026-12-18T08:00:00-04:00'),
      'abc|2026-12-18',
    );
  });

  it('colapsa destinatarios repetidos por error y conserva chats distintos', () => {
    const destinos = destinatariosUnicosRecordatorio([
      { chatId: '111', nombre: 'Ana' },
      { chatId: '111.0', nombre: 'Ana duplicada' },
      { chatId: ' 111 ', nombre: 'Ana otra vez' },
      { chatId: '222', nombre: 'Luis' },
      { chatId: '', nombre: 'vacío' },
    ]);
    assert.deepEqual(
      destinos.map((d) => d.chatId),
      ['111', '222'],
    );
    assert.equal(destinos[0].nombre, 'Ana');
  });

  it('un unique 23505 o error desconocido no reenvía; tabla ausente sí degrada', () => {
    assert.equal(decisionTrasInsertarRecordatorio(null), 'enviar');
    assert.equal(
      decisionTrasInsertarRecordatorio({ code: '23505', message: 'duplicate key' }),
      'omitir',
    );
    assert.equal(
      decisionTrasInsertarRecordatorio({
        message: 'duplicate key value violates unique constraint',
      }),
      'omitir',
    );
    assert.equal(
      decisionTrasInsertarRecordatorio({ code: '42501', message: 'rls' }),
      'omitir',
    );
    assert.equal(
      decisionTrasInsertarRecordatorio({
        code: 'PGRST205',
        message: "Could not find the table 'public.contabilidad_credito_recordatorios' in the schema cache",
      }),
      'enviar_sin_log',
    );
  });

  it('prepara como máximo un envío por factura y día, con destinatarios únicos', () => {
    const a = credito({ purchaseInvoiceId: 'fa', diasHasta: -1 });
    const b = credito({ purchaseInvoiceId: 'fb', diasHasta: 0, estado: 'por_pagar' });
    const { envios, omitidos } = prepararEnviosRecordatorioCredito({
      hoyIso: '2026-12-18',
      yaReclamados: [],
      candidatos: [
        { credito: a, tipo: 'vencido' },
        { credito: a, tipo: 'vencido' },
        { credito: b, tipo: 'vencimiento' },
        { credito: credito({ purchaseInvoiceId: 'fc', diasHasta: 3 }), tipo: '3_dias' },
      ],
      responsablesPorId: {
        fa: [
          { chatId: '1', nombre: 'Ana' },
          { chatId: '1.0', nombre: 'Ana' },
          { chatId: '2', nombre: 'Luis' },
        ],
        fb: [{ chatId: '9', nombre: 'Contador' }],
        fc: [],
      },
    });
    assert.equal(envios.length, 2);
    assert.equal(omitidos, 2);
    assert.deepEqual(
      envios.map((e) => e.credito.purchaseInvoiceId),
      ['fa', 'fb'],
    );
    assert.deepEqual(
      envios[0].destinos.map((d) => d.chatId),
      ['1', '2'],
    );
  });

  it('omite una factura ya reclamada ese día (segunda corrida del cron)', () => {
    const a = credito({ purchaseInvoiceId: 'fa' });
    const { envios, omitidos } = prepararEnviosRecordatorioCredito({
      hoyIso: '2026-12-18',
      yaReclamados: [claveFacturaDiaRecordatorio('fa', '2026-12-18')],
      candidatos: [{ credito: a, tipo: 'vencido' }],
      responsablesPorId: { fa: [{ chatId: '1', nombre: 'Ana' }] },
    });
    assert.equal(envios.length, 0);
    assert.equal(omitidos, 1);
  });

  it('creditosParaRecordarHoy sigue eligiendo 3 días, hoy y vencidos', () => {
    const items = creditosParaRecordarHoy(
      [
        credito({ diasHasta: 3, purchaseInvoiceId: 'a', estado: 'por_pagar' }),
        credito({ diasHasta: 0, purchaseInvoiceId: 'b', estado: 'por_pagar' }),
        credito({ diasHasta: -1, purchaseInvoiceId: 'c' }),
        credito({ diasHasta: 2, purchaseInvoiceId: 'd', estado: 'por_pagar' }),
      ],
      true,
    );
    assert.deepEqual(
      items.map((x) => x.tipo),
      ['3_dias', 'vencimiento', 'vencido'],
    );
  });
});

describe('reclamarRecordatorioFacturaDia', () => {
  it('inserta factura+día y trata 23505 como ya enviado', async () => {
    const inserts: unknown[] = [];
    const cliente = {
      from(tabla: string) {
        assert.equal(tabla, 'contabilidad_credito_recordatorios');
        return {
          insert: async (row: Record<string, unknown>) => {
            inserts.push(row);
            if (inserts.length > 1) {
              return { error: { code: '23505', message: 'duplicate key value' } };
            }
            return { error: null };
          },
        };
      },
    } as unknown as SupabaseClient;

    const params = {
      purchaseInvoiceId: 'fa',
      tipo: 'vencido' as const,
      hoy: '2026-12-18',
      chatId: '111.0',
    };
    assert.equal(await reclamarRecordatorioFacturaDia(cliente, params), true);
    assert.equal(await reclamarRecordatorioFacturaDia(cliente, params), false);
    assert.equal(inserts.length, 2);
    assert.equal((inserts[0] as { chat_id: string }).chat_id, '111');
    assert.equal((inserts[0] as { enviado_el: string }).enviado_el, '2026-12-18');
  });
});
