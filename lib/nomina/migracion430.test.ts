import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(
  join(process.cwd(), 'supabase/migrations/430_nomina_etapa6_tabulador_egresos_reportes.sql'),
  'utf8',
);

describe('migración 430 etapa 6', () => {
  it('tabulador por nivel con vigencia y semilla homologada 2026', () => {
    assert.match(sql, /create table if not exists public\.rrhh_tabulador_niveles/);
    assert.match(sql, /unique \(nivel, vigencia_desde\)/);
    assert.match(sql, /\(2, 2256\.84, '2026-08-19'/);
    assert.match(sql, /\(9, 3326\.76, '2026-08-19'/);
  });
  it('egresos con motivos y liquidación final', () => {
    assert.match(sql, /create table public\.rrhh_egresos/);
    assert.match(sql, /'renuncia', 'despido_justificado', 'despido_injustificado', 'fin_obra', 'mutuo_acuerdo'/);
    assert.match(sql, /tipo in \('beneficios', 'final'\)/);
    assert.match(sql, /indemnizacion_art92_en_paquete boolean not null default false/);
  });
  it('RLS activo, anon revocado y bucket privado', () => {
    assert.match(sql, /alter table public\.rrhh_tabulador_niveles enable row level security/);
    assert.match(sql, /alter table public\.rrhh_egresos enable row level security/);
    assert.match(sql, /revoke all on public\.rrhh_egresos from anon/);
    assert.match(sql, /set public = false where id = 'nomina-recibos'/);
  });
});
