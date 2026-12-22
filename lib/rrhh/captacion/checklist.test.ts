import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  TIPOS_DOCUMENTO_CAPTACION,
  checklistCompleto,
  estadoTrasSubir,
  resumenChecklist,
} from '@/lib/rrhh/captacion/checklist';

describe('checklist de documentos', () => {
  it('incompleto si falta un tipo o no está validado', () => {
    const parcial = TIPOS_DOCUMENTO_CAPTACION.slice(0, 4).map((tipo) => ({
      tipo,
      estado: 'validado' as const,
    }));
    assert.equal(checklistCompleto(parcial), false);
    const todosPendientes = TIPOS_DOCUMENTO_CAPTACION.map((tipo) => ({
      tipo,
      estado: 'cargado' as const,
    }));
    assert.equal(checklistCompleto(todosPendientes), false);
  });

  it('completo solo con los 5 validados', () => {
    const ok = TIPOS_DOCUMENTO_CAPTACION.map((tipo) => ({ tipo, estado: 'validado' as const }));
    assert.equal(checklistCompleto(ok), true);
    const r = resumenChecklist(ok);
    assert.equal(r.completo, true);
    assert.equal(r.validados, 5);
    assert.equal(r.pendientes, 0);
  });

  it('subir un pendiente lo deja cargado; uno validado no retrocede', () => {
    assert.equal(estadoTrasSubir('pendiente'), 'cargado');
    assert.equal(estadoTrasSubir(null), 'cargado');
    assert.equal(estadoTrasSubir('validado'), 'validado');
  });
});
