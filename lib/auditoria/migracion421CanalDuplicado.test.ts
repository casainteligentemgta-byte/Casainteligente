import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const sql = readFileSync(
  join(process.cwd(), 'supabase/migrations/421_canal_estado_duplicado_ocr_fondo.sql'),
  'utf8',
)
const sinComentarios = sql.replace(/--.*$/gm, '')

describe('migración 421: estado duplicado y OCR de fondo', () => {
  it('es aditiva e idempotente (drop if exists + create if not exists / replace de índices)', () => {
    assert.match(sql, /drop constraint if exists ci_facturas_canal_pendientes_estado_check/)
    assert.match(sql, /add constraint ci_facturas_canal_pendientes_estado_check/)
    assert.match(sql, /'duplicado'/)
    assert.match(sql, /drop index if exists public\.uq_facturas_canal_rif_numero/)
    assert.match(sql, /create unique index uq_facturas_canal_rif_numero/)
    assert.match(sql, /create index if not exists idx_ci_facturas_canal_procesando_updated/)
    assert.doesNotMatch(sinComentarios, /\b(truncate|drop table)\b/i)
  })

  it('excluye duplicado y rechazado de los índices únicos, igual que error', () => {
    assert.match(
      sinComentarios,
      /not in \('error', 'duplicado', 'rechazado'\)/,
    )
  })

  it('no ejecuta DML contra filas de producción', () => {
    assert.doesNotMatch(sinComentarios, /\b(insert into|update |delete from)\b/i)
  })
})
