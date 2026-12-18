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
    assert.match(proc, /encolarEnFondo/)
    assert.match(proc, /esperaMs: 0/)
  })

  it('el cron de rescate corre cada 5 minutos, no una vez al día', () => {
    const vercel = leer('vercel.json')
    assert.match(
      vercel,
      /"path": "\/api\/cron\/facturas-ocr-reintentos"[\s\S]*?"schedule": "\*\/5 \* \* \* \*"/,
    )
    const cron = leer('app/api/cron/facturas-ocr-reintentos/route.ts')
    assert.match(cron, /rescatarLecturasAtascadas/)
  })
})
