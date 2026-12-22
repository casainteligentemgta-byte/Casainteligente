/**
 * Ejecutar: npx tsx --test lib/nomina/migracion428.test.ts
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql428 = readFileSync(
  join(process.cwd(), 'supabase/migrations/428_nomina_deducciones_recibos.sql'),
  'utf8',
);

describe('migración 428 deducciones + recibos', () => {
  it('crea config legal 2026 y espejo en ci_config_nomina', () => {
    assert.match(sql428, /ci_config_nomina_legal/);
    assert.match(sql428, /2026-01-01/);
    assert.match(sql428, /ivss_trabajador/);
    assert.match(sql428, /parametros_legales/);
    assert.match(sql428, /ivss_patronal numeric\(8, 4\) not null default 0\.11/);
  });

  it('amplía estados del periodo y congela tasa', () => {
    assert.match(sql428, /borrador.*abierto.*calculado.*aprobado.*pagado/s);
    assert.match(sql428, /tasa_bcv_fecha/);
    assert.match(sql428, /tasa_congelada/);
  });

  it('recibos con token, RLS por entidad y bucket privado', () => {
    assert.match(sql428, /ci_nomina_obra_recibos/);
    assert.match(sql428, /generado.*enviado.*visto.*firmado.*observado/s);
    assert.match(sql428, /ci_tiene_permiso_en_entidad/);
    assert.match(sql428, /nomina-recibos/);
    assert.match(sql428, /revoke all on public\.ci_nomina_obra_recibos from anon/i);
  });

  it('triggers con search_path fijo y sin EXECUTE a anon', () => {
    assert.match(sql428, /set search_path = public, pg_temp/);
    assert.match(
      sql428,
      /revoke execute on function public\.actualizar_updated_at_ci_nomina_obra_recibos\(\) from public, anon, authenticated/i,
    );
    assert.match(
      sql428,
      /revoke execute on function public\.actualizar_updated_at_ci_config_nomina_legal\(\) from public, anon, authenticated/i,
    );
  });

  it('es idempotente y defensiva en preview vacío', () => {
    assert.match(sql428, /to_regclass\('public\.ci_nomina_obra_periodos'\) is null/);
    assert.match(sql428, /create table if not exists|if to_regclass\('public\.ci_nomina_obra_recibos'\) is null/);
    assert.match(sql428, /NO APLICAR en producción/);
  });
});
