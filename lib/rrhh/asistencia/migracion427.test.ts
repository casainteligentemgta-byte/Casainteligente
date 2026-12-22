import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql427 = readFileSync(
  join(process.cwd(), 'supabase/migrations/427_rrhh_ficha_asistencia.sql'),
  'utf8',
);

describe('migración 427 ficha + asistencia', () => {
  it('extiende rrhh_asistencias_diarias y no crea tabla paralela de asistencia diaria', () => {
    assert.match(sql427, /rrhh_asistencias_diarias/);
    assert.match(sql427, /rrhh_asistencias_diarias_empleado_sitio_fecha_key/);
    assert.doesNotMatch(sql427, /create table public\.rrhh_asistencia_obra/i);
    assert.doesNotMatch(sql427, /create table public\.ci_asistencia/i);
  });

  it('revoca EXECUTE del seed parafiscales a authenticated y fija search_path', () => {
    assert.match(
      sql427,
      /revoke execute on function public\.rrhh_seed_parafiscales_al_contratar\(\) from authenticated/i,
    );
    assert.match(sql427, /revoke execute on function public\.rrhh_seed_parafiscales_al_contratar\(\) from anon/i);
    assert.match(sql427, /rrhh_seed_parafiscales_al_contratar\(\)[\s\S]*search_path = public, pg_temp/);
  });

  it('RLS de asistencia y accesos; helper de capataz', () => {
    assert.match(sql427, /rrhh_puede_marcar_asistencia/);
    assert.match(sql427, /ci_tiene_permiso_en_entidad/);
    assert.match(sql427, /ingeniero_residente/);
    assert.match(sql427, /create policy rrhh_asistencias_diarias_all/i);
    assert.match(sql427, /create policy rrhh_accesos_obra_all/i);
    assert.match(sql427, /revoke all on public\.rrhh_asistencias_diarias from anon/i);
    assert.match(
      sql427,
      /if to_regclass\('public\.rrhh_asistencias_diarias'\) is null then[\s\S]*drop trigger if exists tr_rrhh_asistencias_diarias_updated/,
    );
  });

  it('fija search_path de triggers de nómina', () => {
    assert.match(sql427, /actualizar_updated_at_ci_config_nomina/);
    assert.match(sql427, /actualizar_updated_at_ci_nomina_obra_periodos/);
    assert.match(sql427, /set search_path = public, pg_temp/);
  });
});
