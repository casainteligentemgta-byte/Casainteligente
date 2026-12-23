/**
 * Ejecutar: npx tsx --test lib/nomina/migracion429.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(
  join(process.cwd(), 'supabase/migrations/429_nomina_liquidacion_vacaciones_prestaciones_paquete.sql'),
  'utf8',
);

describe('migración 429 liquidación + paquete', () => {
  it('agrega parámetros legales versionados', () => {
    assert.match(sql, /ci_config_nomina_legal add column if not exists utilidades_dias_anuales/);
    assert.match(sql, /prestaciones_tasa_interes_anual/);
    assert.match(sql, /paquete_dias_por_mes numeric\(6,2\) not null default 7/);
  });
  it('modalidad con paquete y convención; sin semilla de prorrateo por empresa', () => {
    assert.match(sql, /rrhh_liquidacion_modalidad_entidad/);
    assert.match(sql, /modalidad in \('ley', 'paquete', 'convencion'\)/);
    assert.doesNotMatch(sql, /'NEROCA', 'paquete', true/);
    assert.doesNotMatch(sql, /'PROCODIMA', 'paquete', true/);
  });
  it('parámetros de la convención colectiva y tasas de interés BCV', () => {
    assert.match(sql, /cct_utilidades_dias_anuales numeric\(6,2\) not null default 100/);
    assert.match(sql, /cct_vacaciones_bono_dias_anuales numeric\(6,2\) not null default 80/);
    assert.match(sql, /create table if not exists public\.rrhh_tasas_interes_bcv/);
  });
  it('override por trabajador y liquidaciones con firma', () => {
    assert.match(sql, /modalidad_override/);
    assert.match(sql, /prorrateo_override/);
    assert.match(sql, /create table public\.rrhh_liquidaciones/);
    assert.match(sql, /generado.*enviado.*visto.*firmado.*observado/s);
  });
  it('RLS activo, anon revocado y bucket privado', () => {
    assert.match(sql, /enable row level security/);
    assert.match(sql, /revoke all on public\.%I from anon/);
    assert.match(sql, /ci_tiene_permiso_en_entidad/);
    assert.match(sql, /set public = false where id = 'nomina-recibos'/);
    assert.match(sql, /set search_path = public, pg_temp/);
  });
});
