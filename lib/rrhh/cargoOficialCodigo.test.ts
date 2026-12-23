import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cargoOficialPorCodigo } from '@/lib/constants/cargosObreros';
import { resolverOficio } from '@/lib/rrhh/cargaMasivaObreros';

describe('código de cargo obligatorio',
  () => {
    it('acepta código oficial con punto o coma', () => {
      assert.equal(cargoOficialPorCodigo('2.1')?.nivel, 2);
      assert.equal(cargoOficialPorCodigo('3,2')?.nombre, 'ALBAÑIL DE 2da.');
    });
    it('sin código o código ajeno: sin cargo oficial', () => {
      assert.equal(cargoOficialPorCodigo(null), null);
      assert.equal(cargoOficialPorCodigo(''), null);
      assert.equal(cargoOficialPorCodigo('EXPRESS'), null);
    });
    it('texto genérico no se resuelve; denominación oficial exacta sí', () => {
      assert.equal(resolverOficio('albañil'), null);
      assert.equal(resolverOficio('operador'), null);
      assert.equal(resolverOficio('Albañil de 1ra')?.codigo, '5.1');
      assert.equal(resolverOficio('5,1 Albañil de 1ra')?.codigo, '5.1');
    });
  },
);
