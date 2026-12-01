import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularTotalesCuadroCompras,
  esCompraAnuladaOPrestamo,
  esCompraSinConfirmar,
  inferirMonedaSinDefinir,
  montosFilaCuadro,
  resolverMonedaCompraCuadro,
  totalesLineasCuadro,
} from './cuadroComprasMontos';
import {
  mapCanalPendienteACompraLista,
  type CompraListaUnificada,
} from './mapCanalPendienteCompra';
import {
  buildLineasCuadroDesdeCompras,
  comprasCuadroSpreadsheetMl,
  filaComprasAValores,
  lineasComprasAoa,
} from './comprasExportShare';
import { COMPRAS_CUADRO_HEADERS } from './comprasCuadroColumnas';
import { montosBimonetariosLista, subtotalBsLineaCompra, subtotalUsdLineaCompra } from './monedaCompra';
import { buildComprasCuadroPrintHtml } from './comprasCuadroPrintHtml';
import { lineasComprasATsv } from './ordenarLineasCompras';

const TASA = 930.0032;
const DIMA = 'ec808c0e-a3d7-41ff-8ad3-bbb55dcc6179';
const RANCHO = 'rancho';

/** Préstamo DIMAGUINAS convertido el 30-11 (d442101b): no es compra. */
const prestamo: CompraListaUnificada = {
  id: 'd442101b-5912-403a-b056-a3eebdfa050c',
  purchase_invoice_id: null,
  proyecto_id: RANCHO,
  entidad_id: DIMA,
  entidad_nombre: 'DIMAQUINAS, c.a',
  invoice_number: 'EMG-S/N',
  supplier_rif: '',
  supplier_name: 'DIMAGUINAS, C.A.',
  fecha: '2026-11-30',
  total_amount: 1440,
  total_amount_usd: 1440,
  tasa_bcv_ves_por_usd: 928.5454,
  moneda: 'USD',
  moneda_original: 'USD',
  monto_ves: 1337105.38,
  monto_usd: 1440,
  origen: 'FRM_PRESTAMO',
  estado: 'REGISTRADA',
  cco_estado: 'ANULADO',
  notas: 'ANULADA: era préstamo desde Juan Griego, no compra DIMAGUINAS (1.440 USD).',
  document_file_name: null,
  created_at: '2026-11-30T12:00:00Z',
  fuente_lista: 'app',
  contabilidad_compra_lineas: [
    { descripcion: 'CEMENTO', item_code: null, cantidad: 48, precio_unitario: 30, subtotal: 1440 },
  ],
};

/** Nota de entrega Acrópolis 01-12 en «extraído» sin moneda (los precios son USD). */
const acropolis = mapCanalPendienteACompraLista({
  id: '9123ac98-2a36-43bd-bc09-b9ff74b88a9a',
  canal: 'telegram',
  estado: 'extraido',
  entidad_id: DIMA,
  proyecto_id: RANCHO,
  document_file_name: null,
  created_at: '2026-12-01T13:13:26Z',
  extracted: {
    date: '2026-12-01',
    moneda: null,
    supplier_name: 'INVERSIONES ACROPOLIS CA',
    supplier_rif: 'J-31623301-4',
    invoice_number: '',
    total_amount: 273,
    items: [
      { description: 'Saco Pego gris 3-50', quantity: 50, unit_price: 3.5 },
      { description: 'Pares guante Tela 1-50', quantity: 60, unit_price: 1.5 },
      { description: 'Disco Corte 7 1/2 2', quantity: 4, unit_price: 2 },
    ],
  },
});

/** Ferretería Mundial 00100563 en «extraído», en Bs. */
const ferreteria = mapCanalPendienteACompraLista({
  id: 'ad6bd8d5-35f0-4481-8aed-f07b1d7a8af5',
  canal: 'telegram',
  estado: 'extraido',
  entidad_id: DIMA,
  proyecto_id: RANCHO,
  document_file_name: null,
  created_at: '2026-11-30T20:06:54Z',
  extracted: {
    date: '2026-11-30',
    moneda: 'VES',
    supplier_name: 'FERRETERIA MUNDIAL C.A',
    supplier_rif: 'J-065027207',
    invoice_number: '00100563',
    total_amount: 123032.88,
    items: [
      { description: 'PLASTICO EN ROLLO NEGRO X MT (E)', quantity: 15, unit_price: 6499.85 },
      { description: 'CUCHARA PUNTA CUADRADA', quantity: 0, unit_price: 0 },
    ],
  },
});

const tasaFija = () => TASA;
const compras = [prestamo, acropolis, ferreteria].map((c) => ({ ...c, entidad_nombre: 'DIMAQUINAS, c.a' }));

describe('cuadro de compras — anuladas y préstamos', () => {
  it('detecta préstamo / anulada por origen, cco_estado, estado o notas', () => {
    assert.equal(esCompraAnuladaOPrestamo(prestamo), true);
    assert.equal(esCompraAnuladaOPrestamo({ origen: 'TELEGRAM', cco_estado: 'ANULADO' }), true);
    assert.equal(esCompraAnuladaOPrestamo({ origen: 'FRM_PRESTAMO' }), true);
    assert.equal(esCompraAnuladaOPrestamo({ estado: 'ANULADA' }), true);
    assert.equal(esCompraAnuladaOPrestamo({ notas: 'ANULADA: duplicada' }), true);
    assert.equal(esCompraAnuladaOPrestamo({ origen: 'TELEGRAM', cco_estado: 'PAGADO', estado: 'REGISTRADA' }), false);
  });

  it('el préstamo no genera líneas ni suma', () => {
    const filas = buildLineasCuadroDesdeCompras(compras, tasaFija);
    assert.ok(!filas.some((f) => f.factura === 'EMG-S/N'));
    const t = calcularTotalesCuadroCompras(compras, tasaFija, montosBimonetariosLista);
    assert.equal(t.excluidasAnuladas, 1);
    assert.ok(t.general.usd < 1440);
  });
});

describe('cuadro de compras — moneda', () => {
  it('canal sin moneda no se convierte en Bs en silencio', () => {
    assert.equal(acropolis.moneda, null);
    assert.equal(acropolis.moneda_sin_definir, true);
  });

  it('supone USD si como Bs sería < 1 USD, Bs si como USD sería ≥ 20 tasas, y si no, sin definir', () => {
    assert.equal(inferirMonedaSinDefinir(273, TASA), 'USD');
    assert.equal(inferirMonedaSinDefinir(123032.88, TASA), 'VES');
    assert.equal(inferirMonedaSinDefinir(5000, TASA), null);
    assert.equal(inferirMonedaSinDefinir(273, null), null);
    assert.equal(resolverMonedaCompraCuadro(acropolis, TASA).estadoMoneda, 'supuesta');
  });

  it('Acrópolis: P.U. y subtotal en USD, sin volver a dividir por la tasa', () => {
    const filas = buildLineasCuadroDesdeCompras(compras, tasaFija).filter((f) =>
      f.proveedor.startsWith('INVERSIONES ACROPOLIS'),
    );
    assert.equal(filas.length, 3);
    const pego = montosFilaCuadro(filas[0]!);
    assert.equal(pego.moneda, 'USD');
    assert.equal(pego.estadoMoneda, 'supuesta');
    assert.equal(pego.puUsd, 3.5);
    assert.equal(pego.subtotalUsd, 175);
    assert.equal(pego.subtotalBs, Math.round(175 * TASA * 100) / 100);
    assert.equal(subtotalUsdLineaCompra(filas[1]!), 90);
    assert.equal(subtotalUsdLineaCompra(filas[2]!), 8);
    assert.ok(filas.every((f) => f.sinConfirmar === true));
  });

  it('Ferretería Mundial (Bs): USD = Bs ÷ tasa', () => {
    const filas = buildLineasCuadroDesdeCompras(compras, tasaFija).filter((f) =>
      f.proveedor.startsWith('FERRETERIA'),
    );
    const plastico = montosFilaCuadro(filas[0]!);
    assert.equal(plastico.moneda, 'VES');
    assert.equal(plastico.subtotalBs, 123032.88);
    assert.equal(plastico.subtotalUsd, Math.round((123032.88 / TASA) * 100) / 100);
  });

  it('línea USD sin tasa: Subtotal Bs vacío, nunca el nominal USD', () => {
    const m = montosFilaCuadro({
      esLinea: true,
      cantidad: 50,
      precioUnitario: 3.5,
      montoBs: 175,
      montoUsd: 175,
      monedaOriginal: 'USD',
      tasaBcv: null,
    });
    assert.equal(m.subtotalUsd, 175);
    assert.equal(m.subtotalBs, null);
    assert.equal(m.puBs, null);
  });

  it('moneda sin definir: sin montos convertidos y no suma', () => {
    const fila = {
      esLinea: true,
      cantidad: 2,
      precioUnitario: 2500,
      montoBs: 5000,
      monedaOriginal: 'VES',
      estadoMoneda: 'sin_definir' as const,
      tasaBcv: TASA,
    };
    const m = montosFilaCuadro(fila);
    assert.equal(m.subtotalBs, null);
    assert.equal(m.subtotalUsd, null);
    assert.equal(subtotalBsLineaCompra(fila), 0);
    assert.equal(totalesLineasCuadro([fila]).sinDefinir, 1);
  });

  it('compra USD guardada en el canal (moneda USD) usa el total como USD', () => {
    const real = mapCanalPendienteACompraLista({
      id: 'r',
      canal: 'telegram',
      estado: 'extraido',
      document_file_name: null,
      created_at: '2026-11-30T13:00:00Z',
      extracted: { date: '2026-11-30', moneda: 'USD', total_amount: 155.65, items: [] },
    });
    const { bs, usd } = montosBimonetariosLista(real, TASA);
    assert.equal(usd, 155.65);
    assert.equal(bs, Math.round(155.65 * TASA * 100) / 100);
  });
});

describe('cuadro de compras — confirmación y totales del filtro 26-11 a 02-12', () => {
  it('Telegram en «extraído» queda sin confirmar; compra registrada, confirmada', () => {
    assert.equal(esCompraSinConfirmar(acropolis), true);
    assert.equal(esCompraSinConfirmar({ id: 'uuid', estado: 'REGISTRADA' }), false);
    assert.equal(esCompraSinConfirmar({ id: 'canal-x', estado: 'REGISTRADA', canal_estado: 'confirmado' }), false);
  });

  it('totales: sin el préstamo, sin confirmar aparte', () => {
    const t = calcularTotalesCuadroCompras(compras, tasaFija, montosBimonetariosLista);
    assert.deepEqual(t.confirmadas, { usd: 0, bs: 0, documentos: 0 });
    assert.equal(t.sinConfirmar.documentos, 2);
    const usdEsperado = Math.round((273 + Math.round((123032.88 / TASA) * 100) / 100) * 100) / 100;
    assert.equal(t.sinConfirmar.usd, usdEsperado);
    assert.equal(t.sinConfirmar.bs, Math.round((Math.round(273 * TASA * 100) / 100 + 123032.88) * 100) / 100);
    assert.equal(t.monedaSupuesta, 1);
  });
});

describe('cuadro de compras — Excel / TSV / PDF', () => {
  const filas = buildLineasCuadroDesdeCompras(compras, tasaFija);

  it('columnas separadas por moneda', () => {
    for (const h of ['Moneda', 'P.U. USD', 'P.U. Bs', 'Subtotal USD', 'Subtotal Bs', 'Tasa BCV', 'Estado']) {
      assert.ok((COMPRAS_CUADRO_HEADERS as readonly string[]).includes(h), h);
    }
    assert.ok(!(COMPRAS_CUADRO_HEADERS as readonly string[]).includes('P.U.'));
  });

  it('fila Excel de Acrópolis: USD en columnas USD, Bs convertido, estado sin confirmar', () => {
    const fila = filas.find((f) => f.articulo === 'Saco Pego gris 3-50')!;
    const v = filaComprasAValores(fila);
    const col = (h: string) => v[COMPRAS_CUADRO_HEADERS.indexOf(h as never)];
    assert.equal(col('Moneda'), 'USD (supuesta)');
    assert.equal(col('P.U. USD'), 3.5);
    assert.equal(col('Subtotal USD'), 175);
    assert.equal(col('Subtotal Bs'), Math.round(175 * TASA * 100) / 100);
    assert.equal(col('Estado'), 'Sin confirmar');
    assert.equal(col('Entidad'), 'DIMAQUINAS, c.a');
    assert.equal(v.length, COMPRAS_CUADRO_HEADERS.length);
  });

  it('Excel, TSV y PDF no incluyen el préstamo y usan las mismas columnas', () => {
    const aoa = lineasComprasAoa(filas);
    assert.deepEqual(aoa[0], [...COMPRAS_CUADRO_HEADERS]);
    const xml = comprasCuadroSpreadsheetMl(filas);
    assert.ok(!xml.includes('EMG-S/N'));
    assert.match(xml, /Subtotal USD/);
    const tsv = lineasComprasATsv(filas);
    assert.equal(tsv.split('\n')[0]!.split('\t').length, COMPRAS_CUADRO_HEADERS.length);
    const lineas = totalesLineasCuadro(filas);
    const html = buildComprasCuadroPrintHtml({
      subtitulo: 'test',
      filas,
      totalUsd: lineas.confirmadas.usd,
      totalBs: lineas.confirmadas.bs,
      sinConfirmar: lineas.sinConfirmar,
    });
    assert.ok(!html.includes('EMG-S/N'));
    assert.match(html, /Sin confirmar \(no incluido arriba\)/);
    assert.match(html, /\$175\.00/);
    assert.ok(!html.includes('$0.19'));
  });
});
