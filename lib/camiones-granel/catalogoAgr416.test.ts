import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('migración 416: materiales a granel M3', () => {
  it('inserta Arena integral, Piedra bruta de cantera y Piedra bruta de Guarame en M3', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/416_ci_camiones_granel.sql'),
      'utf8',
    );
    assert.match(sql, /AGR-014/);
    assert.match(sql, /Arena integral/);
    assert.match(sql, /AGR-015/);
    assert.match(sql, /Piedra bruta de cantera/);
    assert.match(sql, /AGR-016/);
    assert.match(sql, /Piedra bruta de Guarame/);
    assert.match(sql, /on conflict \(codigo\) do nothing/);
    assert.match(sql, /'M3'/);
  });
});
