import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { calcularKpisOficiales } from './kpisOficiales'
import {
  construirMensajeTelegramAuditorCco,
  hallazgoGastosVsRecibido,
  lineaGastadoObraTelegram,
  type CcoAuditorContinuoObra,
  type CcoAuditorContinuoResult,
  type CcoHallazgo,
} from './auditorContinuo'

function resumenObra(
  partial: Partial<CcoAuditorContinuoObra['resumen']>,
): CcoAuditorContinuoObra['resumen'] {
  return {
    higiene_auditoria: 0,
    higiene_duplicados: 0,
    higiene_ingresos_gemelos: 0,
    devaluacion_a_corregir: false,
    contratos_pagados_de_mas: 0,
    contratos_con_anticipo: 0,
    pagos_huerfanos: 0,
    saldo_caja: null,
    gastado_usd: null,
    gastado_ves: null,
    ingresos_usd: null,
    ...partial,
  }
}

function resultConObra(opts: {
  hallazgos: CcoHallazgo[]
  resumen: CcoAuditorContinuoObra['resumen']
}): CcoAuditorContinuoResult {
  const obras: CcoAuditorContinuoObra[] = [
    {
      proyecto_id: 'th-4',
      obra_label: 'TH-4',
      ok: true,
      hallazgos: opts.hallazgos,
      resumen: opts.resumen,
    },
  ]
  return {
    ok: true,
    revisadas: 1,
    con_hallazgos: opts.hallazgos.length > 0 ? 1 : 0,
    total_hallazgos: opts.hallazgos.length,
    obras,
    notificado: false,
    notify_razon: opts.hallazgos.length ? 'test' : 'sin_hallazgos',
    evento_ids: [],
  }
}

describe('auditor CCO: gastado vs saldo negativo', () => {
  it('ingresos 0 y costo 2,563.21: sin hallazgo; el aviso muestra lo gastado', () => {
    const kpis = calcularKpisOficiales({
      ingresosUsd: [],
      honorariosPctGlobal: 0,
      gastos: [
        {
          monto_usd: 2512.16,
          honorarios_usd: 51.05,
          monto_ves: 100000,
          cco_estado: 'PAGADO',
        },
      ],
    })
    assert.equal(Number(kpis.costoTotal.toFixed(2)), 2563.21)
    assert.equal(kpis.ingresos, 0)
    assert.equal(kpis.gastosNetos, 2512.16)
    assert.equal(kpis.adminDelegada, 51.05)
    assert.ok(kpis.saldoCaja < -1)

    const hallazgo = hallazgoGastosVsRecibido(kpis)
    assert.equal(hallazgo, null)

    const resumen = resumenObra({
      saldo_caja: kpis.saldoCaja,
      gastado_usd: kpis.costoTotal,
      gastado_ves: kpis.gastadoVes,
      ingresos_usd: kpis.ingresos,
    })
    const linea = lineaGastadoObraTelegram(resumen)
    assert.match(linea, /Gastado en la obra: \$2,563\.21/)
    assert.doesNotMatch(linea, /-\$/)
    assert.doesNotMatch(linea, /Saldo en caja negativo/)

    const msgSinHallazgos = construirMensajeTelegramAuditorCco(
      resultConObra({ hallazgos: [], resumen }),
    )
    assert.doesNotMatch(msgSinHallazgos, /TH-4/)
    assert.doesNotMatch(msgSinHallazgos, /Gastado en la obra/)

    // El aviso solo lista obras con hallazgos reales; se usa uno ajeno a caja
    // para comprobar la línea de gastado y que nunca imprime saldo negativo.
    const msg = construirMensajeTelegramAuditorCco(
      resultConObra({
        hallazgos: [
          {
            codigo: 'contrato_sin_monto',
            severidad: 'baja',
            titulo: 'Contrato sin monto',
            detalle: 'Monto base 0',
          },
        ],
        resumen,
      }),
    )
    assert.match(msg, /Gastado en la obra: \$2,563\.21/)
    assert.doesNotMatch(msg, /Saldo en caja negativo/)
    assert.doesNotMatch(msg, /saldo_caja_negativo/)
    assert.doesNotMatch(msg, /-\$2,563/)
  })

  it('ingresos 1000 y costo 2,563.21: un hallazgo media «Gastos superan lo recibido»', () => {
    const kpis = calcularKpisOficiales({
      ingresosUsd: [1000],
      honorariosPctGlobal: 0,
      gastos: [
        {
          monto_usd: 2512.16,
          honorarios_usd: 51.05,
          cco_estado: 'PAGADO',
        },
      ],
    })
    assert.equal(Number(kpis.costoTotal.toFixed(2)), 2563.21)
    assert.equal(kpis.ingresos, 1000)

    const hallazgo = hallazgoGastosVsRecibido(kpis)
    assert.ok(hallazgo)
    assert.equal(hallazgo.codigo, 'gastos_superan_recibido')
    assert.equal(hallazgo.severidad, 'media')
    assert.equal(hallazgo.titulo, 'Gastos superan lo recibido')
    assert.match(hallazgo.detalle, /Recibido \$1,000\.00 · Gastado \$2,563\.21/)

    const msg = construirMensajeTelegramAuditorCco(
      resultConObra({
        hallazgos: [hallazgo],
        resumen: resumenObra({
          saldo_caja: kpis.saldoCaja,
          gastado_usd: kpis.costoTotal,
          gastado_ves: kpis.gastadoVes,
          ingresos_usd: kpis.ingresos,
        }),
      }),
    )
    assert.match(msg, /Gastado en la obra: \$2,563\.21/)
    assert.match(msg, /Gastos superan lo recibido/)
    assert.match(msg, /Recibido \$1,000\.00 · Gastado \$2,563\.21/)
    assert.doesNotMatch(msg, /Saldo en caja negativo/)
  })
})
