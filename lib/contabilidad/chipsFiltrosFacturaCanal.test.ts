import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CHIPS_FILTRO_CANAL,
  camposDeChip,
  chipFiltroActivo,
  fechaCortaFiltro,
  resumenChipFiltro,
  type ChipFiltroCanalId,
} from './chipsFiltrosFacturaCanal';

const chip = (id: ChipFiltroCanalId) => CHIPS_FILTRO_CANAL.find((c) => c.id === id)!;

describe('chips de filtros — Facturas del canal', () => {
  it('ofrece los 7 chips en el orden pedido y cubre los 11 campos', () => {
    assert.deepEqual(
      CHIPS_FILTRO_CANAL.map((c) => c.etiqueta),
      ['Fecha', 'Proveedor', 'RIF', 'Monto Bs', 'Monto USD', 'Artículo', 'Cantidad'],
    );
    const campos = CHIPS_FILTRO_CANAL.flatMap((c) => c.campos.map((x) => x.campo));
    assert.equal(campos.length, 11);
    assert.equal(new Set(campos).size, 11);
  });

  it('marca activo un chip solo si alguno de sus campos tiene texto', () => {
    assert.equal(chipFiltroActivo(chip('montoUsd'), {}), false);
    assert.equal(chipFiltroActivo(chip('montoUsd'), { montoMaxUsd: '  ' }), false);
    assert.equal(chipFiltroActivo(chip('montoUsd'), { montoMaxUsd: '50' }), true);
    assert.equal(chipFiltroActivo(chip('montoBs'), { montoMaxUsd: '50' }), false);
  });

  it('resume rangos de monto y cantidad', () => {
    assert.equal(resumenChipFiltro(chip('montoUsd'), { montoMinUsd: '10' }), '≥ 10 USD');
    assert.equal(resumenChipFiltro(chip('montoBs'), { montoMaxBs: '5000' }), '≤ 5000 Bs');
    assert.equal(resumenChipFiltro(chip('montoUsd'), { montoMinUsd: '10', montoMaxUsd: '50' }), '10–50 USD');
    assert.equal(resumenChipFiltro(chip('cantidad'), { cantidadMin: '2' }), '≥ 2');
    assert.equal(resumenChipFiltro(chip('cantidad'), {}), '');
  });

  it('resume fechas en formato corto dd-mm', () => {
    assert.equal(fechaCortaFiltro('2026-11-24'), '24-11');
    assert.equal(
      resumenChipFiltro(chip('fecha'), { fechaDesde: '2026-11-24', fechaHasta: '2026-11-30' }),
      '24-11 → 30-11',
    );
    assert.equal(resumenChipFiltro(chip('fecha'), { fechaHasta: '2026-12-04' }), 'hasta 04-12');
  });

  it('recorta textos largos con elipsis', () => {
    assert.equal(resumenChipFiltro(chip('proveedor'), { proveedor: 'Distupeca' }), 'Distupeca');
    const largo = resumenChipFiltro(chip('articulo'), { articulo: 'Fondo antialcalino ecológico' });
    assert.ok(largo.endsWith('…'));
    assert.ok(largo.length <= 14);
  });

  it('la x del chip vacía exactamente sus campos', () => {
    assert.deepEqual(camposDeChip('fecha'), ['fechaDesde', 'fechaHasta']);
    assert.deepEqual(camposDeChip('rif'), ['rif']);
  });

  it('FacturasCanalClient usa el panel de chips en vez de la columna de 11 campos', () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(join(dir, '../../components/contabilidad/FacturasCanalClient.tsx'), 'utf8');
    assert.match(src, /<FiltrosCanalChips/);
    assert.doesNotMatch(src, /FECHA DESDE|CANT\. MÁX\./);
  });
});
