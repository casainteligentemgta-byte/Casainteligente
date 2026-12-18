import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const leer = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8')

describe('OCR Telegram en segundo plano', () => {
  it('el webhook no espera Gemini: encola la lectura con la foto ya guardada', () => {
    const media = leer('lib/telegram/mediaHandlers.ts')
    const n = media.split('encolarEnFondo: true').length - 1
    assert.equal(n >= 3, true, 'foto, duplicado y álbum deben encolar el OCR')

    const proc = leer('lib/telegram/processInvoiceFromTelegram.ts')
    assert.match(proc, /persistirArchivosPendienteCanal/)
    assert.match(proc, /encadenarReintentoOcrPronto/)
    assert.match(proc, /encadenarRescateLecturasAtascadas/)
    assert.match(proc, /encolarEnFondo/)
    assert.match(proc, /esperaMs: 0/)
  })

  it('Hobby: cron diario + rescate al webhook y al abrir la cola (no */5)', () => {
    const vercel = leer('vercel.json')
    const conf = JSON.parse(vercel) as { crons: Array<{ path: string; schedule: string }> }
    const jobs = conf.crons.filter((c) => c.path === '/api/cron/facturas-ocr-reintentos')
    assert.ok(jobs.length >= 1, 'falta el cron de OCR')
    for (const job of jobs) {
      assert.equal(/^\*\/[1-9]/.test(job.schedule), false, `Hobby no admite ${job.schedule}`)
      assert.match(job.schedule, /^\d+ \d+ /)
    }
    const cron = leer('app/api/cron/facturas-ocr-reintentos/route.ts')
    assert.match(cron, /rescatarLecturasAtascadas/)
    const webhook = leer('lib/telegram/webhookRoute.ts')
    assert.match(webhook, /encadenarRescateLecturasAtascadas/)
    const cola = leer('app/api/facturas-canal/pendientes/route.ts')
    assert.match(cola, /encadenarRescateLecturasAtascadas/)
  })
})
