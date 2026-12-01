import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearFakeSupabase } from '@/lib/telegram/testing/fakeSupabase';
import {
  esNumeroDocumentoInternoGenerado,
  formatearNumeroDocumentoInterno,
  necesitaNumeroDocumentoInterno,
  prefijoDocumentoInterno,
  resolverNumeroDocumentoRecepcionUnico,
  siguienteSecuenciaDesdeExistentes,
  slugObraCorta,
} from './numeroDocumentoInterno';

describe('número interno de recepción', () => {
  it('abrevia Rancho Flamboyant como RF y respeta obra_codigo', () => {
    assert.equal(slugObraCorta('Rancho Flamboyant'), 'RF');
    assert.equal(slugObraCorta('Rancho Flamboyant', 'RANCHO'), 'RANCHO');
    assert.equal(slugObraCorta('Obra de la Costa'), 'OC');
    assert.equal(slugObraCorta(''), 'OBRA');
  });

  it('arma EMG-<obra>-<YYYYMMDD>-<secuencia>', () => {
    const prefijo = prefijoDocumentoInterno({
      tipo: 'emergencia',
      obraCorta: 'RF',
      fechaYyyymmdd: '20261130',
    });
    assert.equal(prefijo, 'EMG-RF-20261130-');
    assert.equal(formatearNumeroDocumentoInterno(prefijo, 1), 'EMG-RF-20261130-001');
    assert.equal(formatearNumeroDocumentoInterno(prefijo, 12), 'EMG-RF-20261130-012');
    assert.equal(
      prefijoDocumentoInterno({ tipo: 'prestamo', obraCorta: 'RF', fechaYyyymmdd: '20261130' }),
      'PREST-RF-20261130-',
    );
  });

  it('incrementa la secuencia con los existentes del día', () => {
    const p = 'EMG-RF-20261130-';
    assert.equal(siguienteSecuenciaDesdeExistentes(p, []), 1);
    assert.equal(
      siguienteSecuenciaDesdeExistentes(p, ['EMG-RF-20261130-001', 'EMG-RF-20261130-003', 'otro']),
      4,
    );
  });

  it('detecta genéricos (S/N, Si, 0, -, sin número) y no toca un número real', () => {
    for (const n of ['', 'S/N', 'SN', 'S N', 'Si', 'Sí', 'sin número', '0', '-', '--', 'N/A']) {
      assert.equal(necesitaNumeroDocumentoInterno(n), true, n);
    }
    assert.equal(necesitaNumeroDocumentoInterno('421'), false);
    assert.equal(necesitaNumeroDocumentoInterno('EMG-RF-20261130-001'), false);
    assert.equal(esNumeroDocumentoInternoGenerado('EMG-RF-20261130-001'), true);
    assert.equal(esNumeroDocumentoInternoGenerado('ING-20261126-abc1'), true);
    assert.equal(esNumeroDocumentoInternoGenerado('S/N'), false);
  });

  it('genera EMG-RF-YYYYMMDD-001 y no pisa un número real', async () => {
    const db = crearFakeSupabase({
      ci_proyectos: [{ id: 'obra-1', nombre: 'Rancho Flamboyant' }],
      ci_recepciones_campo: [],
      contabilidad_compras: [],
    });
    const sb = db as unknown as SupabaseClient;
    const gen = await resolverNumeroDocumentoRecepcionUnico(sb, {
      tipo: 'emergencia',
      numDoc: 'S/N',
      proyectoId: 'obra-1',
      fecha: '2026-11-30',
    });
    assert.equal(gen.generado, true);
    assert.equal(gen.numDoc, 'EMG-RF-20261130-001');
    assert.equal(gen.numDocUsuario, 'S/N');

    const real = await resolverNumeroDocumentoRecepcionUnico(sb, {
      tipo: 'emergencia',
      numDoc: '421',
      proyectoId: 'obra-1',
    });
    assert.equal(real.generado, false);
    assert.equal(real.numDoc, '421');
  });
});
