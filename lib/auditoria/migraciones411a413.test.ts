import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const leer = (f: string) => readFileSync(join(process.cwd(), 'supabase/migrations', f), 'utf8')
const m411 = leer('411_reparar_ci_material_aliases.sql')
const m412 = leer('412_conciliacion_frm_lineas_sin_material.sql')
const m413 = leer('413_reparar_contabilidad_compras_monto_pagado_usd.sql')
const sinComentarios = (s: string) => s.replace(/--.*$/gm, '')

describe('migración 411: ci_material_aliases', () => {
  it('es idempotente y no toca datos', () => {
    assert.match(m411, /create table if not exists public\.ci_material_aliases/)
    assert.match(m411, /create or replace function public\.ci_normalizar_alias_material/)
    assert.match(m411, /drop policy if exists "ci_material_aliases_select_anon"/)
    assert.doesNotMatch(sinComentarios(m411), /\b(update|delete from|truncate|drop table)\b/i)
  })
  it('no abre la tabla a anon', () => {
    assert.doesNotMatch(sinComentarios(m411), /for select to anon/i)
    assert.match(m411, /revoke all on table public\.ci_material_aliases from anon/)
  })
})

describe('migración 412: conciliación sin abortar por material', () => {
  const sql = sinComentarios(m412)
  it('mantiene la firma de 386 (8 parámetros con p_tasa_bcv)', () => {
    assert.match(sql, /create or replace function public\.ci_conciliar_frm_con_factura_canal\(\s*p_recepcion_campo_id uuid,\s*p_factura_canal_id uuid,\s*p_extracted_override jsonb/)
    assert.match(sql, /p_tasa_bcv numeric/)
  })
  it('ya no devuelve error por línea sin vincular', () => {
    assert.doesNotMatch(sql, /No se pudo vincular la línea/)
    assert.match(sql, /'lineas_sin_material', to_jsonb\(v_sin_material\)/)
    assert.match(sql, /'advertencias', v_advertencias/)
  })
  it('no toca stock ni inv_movimientos', () => {
    assert.doesNotMatch(sql, /inv_movimientos/)
    assert.doesNotMatch(sql, /stock_available/)
  })
  it('no borra compras_factura_lineas si alguna línea quedó sin material (NOT NULL)', () => {
    assert.match(sql, /if v_reconstruir_cf then\s*delete from public\.compras_factura_lineas/)
  })
  it('los resolvers toleran que falte ci_material_aliases', () => {
    const n = (sql.match(/to_regclass\('public\.ci_material_aliases'\) is not null/g) ?? []).length
    assert.ok(n >= 2)
  })
  it('las funciones quedan solo para service_role', () => {
    assert.match(sql, /revoke execute on function %s from public, anon, authenticated/)
  })
})

describe('migración 413: monto_pagado_usd', () => {
  it('solo agrega la columna', () => {
    assert.match(m413, /add column if not exists monto_pagado_usd numeric\(18, 4\)/)
    assert.doesNotMatch(sinComentarios(m413), /\b(update|delete from|drop)\b/i)
  })
})
