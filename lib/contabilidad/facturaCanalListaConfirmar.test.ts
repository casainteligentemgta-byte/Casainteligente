import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MENSAJE_FACTURA_DUPLICADA } from '@/lib/canal/facturaDuplicada';
import type { ExtractedCanalHeader } from '@/lib/contabilidad/extractedCanal';
import {
  ETIQUETA_COLA_LISTAS,
  clavePosibleDuplicado,
  clavesDuplicadasEnCola,
  esEstadoExtraido,
  evaluarFacturaListaConfirmar,
  evaluacionesColaListaConfirmar,
  fechaPareceInvertida,
  filtrarPendientesColaConfirmar,
  parseColaFiltroCanal,
  proveedorFacturaSospechoso,
  rifFacturaDudoso,
  resumirColaListaConfirmar,
  type PendienteParaListaConfirmar,
} from './facturaCanalListaConfirmar';

const AHORA = new Date('2026-12-18T16:00:00.000Z');

function extractedLimpio(over: Partial<ExtractedCanalHeader> = {}): ExtractedCanalHeader {
  return {
    invoice_number: 'F-1001',
    supplier_name: 'Distupeca, C.A.',
    supplier_rif: 'J-12345678-9',
    date: '2026-12-10',
    total_amount: 1500,
    moneda: 'VES',
    condicion_pago: 'contado',
    confidence_score: 95,
    items: [{ description: 'Cemento', quantity: 10, unit_price: 150 }],
    ...over,
  };
}

function pendienteLimpio(
  over: Partial<PendienteParaListaConfirmar> = {},
): PendienteParaListaConfirmar {
  return {
    id: over.id ?? 'p-limpia',
    estado: 'extraido',
    proyecto_id: 'obra-1',
    ubicacion_destino_id: 'alm-1',
    extracted: extractedLimpio(
      over.extracted === undefined ? undefined : (over.extracted as ExtractedCanalHeader),
    ),
    ...over,
  };
}

describe('parseColaFiltroCanal', () => {
  it('reconoce listas, revisión y el resto como todas', () => {
    assert.equal(parseColaFiltroCanal('listas'), 'listas');
    assert.equal(parseColaFiltroCanal('listas_para_confirmar'), 'listas');
    assert.equal(parseColaFiltroCanal('revision'), 'revision');
    assert.equal(parseColaFiltroCanal('revisión'), 'revision');
    assert.equal(parseColaFiltroCanal(''), 'todas');
    assert.equal(parseColaFiltroCanal(null), 'todas');
  });
});

describe('heurísticas de proveedor, RIF y fecha', () => {
  it('marca DEMOSTRACION, vacío y nombres cortos como proveedor inválido', () => {
    assert.equal(proveedorFacturaSospechoso('DEMOSTRACION'), true);
    assert.equal(proveedorFacturaSospechoso('Demostración'), true);
    assert.equal(proveedorFacturaSospechoso(''), true);
    assert.equal(proveedorFacturaSospechoso('AB'), true);
    assert.equal(proveedorFacturaSospechoso('Distupeca, C.A.'), false);
  });

  it('marca RIF vacío, placeholder y dígitos en cero como dudoso', () => {
    assert.equal(rifFacturaDudoso(''), true);
    assert.equal(rifFacturaDudoso('SIN-RIF'), true);
    assert.equal(rifFacturaDudoso('V-00000000-0'), true);
    assert.equal(rifFacturaDudoso('J-00000000-0'), true);
    assert.equal(rifFacturaDudoso('no-es-rif'), true);
    assert.equal(rifFacturaDudoso('J-12345678-9'), false);
  });

  it('detecta fecha con día/mes invertido respecto de hoy', () => {
    assert.equal(fechaPareceInvertida('2026-05-12', AHORA), true);
    assert.equal(fechaPareceInvertida('2026-12-05', AHORA), false);
    assert.equal(fechaPareceInvertida('2026-12-18', AHORA), false);
    assert.equal(fechaPareceInvertida('2026-12-20', AHORA), false);
  });
});

describe('evaluarFacturaListaConfirmar', () => {
  it('una extraída limpia con obra, almacén y datos pasa', () => {
    const r = evaluarFacturaListaConfirmar(pendienteLimpio(), { ahora: AHORA });
    assert.equal(r.lista, true);
    assert.deepEqual(r.motivos, []);
  });

  it('no está lista si el estado no es extraido', () => {
    const r = evaluarFacturaListaConfirmar(pendienteLimpio({ estado: 'error' }), { ahora: AHORA });
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('no_extraido'));
  });

  it('no está lista si ya tiene purchase_invoice_id', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({ purchase_invoice_id: 'pi-1' }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('ya_confirmada'));
  });

  it('año raro tipo 2020 exige revisión', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({ extracted: extractedLimpio({ date: '2020-03-15' }) }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('fecha_sospechosa'));
  });

  it('fecha invertida (mayo vs diciembre) exige revisión', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({ extracted: extractedLimpio({ date: '2026-05-12' }) }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('fecha_invertida') || r.motivos.includes('fecha_sospechosa'));
  });

  it('fecha confirmada a mano no bloquea aunque sea lejana', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({
        extracted: extractedLimpio({
          date: '2020-03-15',
          fecha_auditoria_confirmada: true,
        }),
      }),
      { ahora: AHORA },
    );
    assert.equal(r.motivos.includes('fecha_sospechosa'), false);
    assert.equal(r.motivos.includes('fecha_invertida'), false);
  });

  it('proveedor DEMOSTRACION exige revisión', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({ extracted: extractedLimpio({ supplier_name: 'DEMOSTRACION' }) }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('proveedor_invalido'));
    assert.match(r.mensajes.join(' '), /DEMOSTRACION/);
  });

  it('RIF dudoso exige revisión', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({ extracted: extractedLimpio({ supplier_rif: 'ABC' }) }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('rif_dudoso'));
  });

  it('monto 0 exige revisión', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({ extracted: extractedLimpio({ total_amount: 0 }) }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('monto_cero'));
  });

  it('duplicado por mensaje de error exige revisión', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({ mensaje_error: MENSAJE_FACTURA_DUPLICADA }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('duplicado'));
  });

  it('el estado duplicado nunca está lista, aunque el extracted esté limpio', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({ estado: 'duplicado' }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('duplicado'));
    assert.equal(r.motivos.includes('no_extraido'), false);
  });

  it('un rechazo marcado como duplicado tampoco está lista', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({
        estado: 'rechazado',
        mensaje_error: 'Duplicado: foto repetida',
      }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('duplicado'));
  });

  it('duplicado por misma clave en la cola exige revisión', () => {
    const r = evaluarFacturaListaConfirmar(pendienteLimpio(), {
      ahora: AHORA,
      clavesDuplicado: new Set([clavePosibleDuplicado(pendienteLimpio())!]),
    });
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('duplicado'));
  });

  it('falta de obra o almacén exige revisión', () => {
    const sinObra = evaluarFacturaListaConfirmar(
      pendienteLimpio({ proyecto_id: null }),
      { ahora: AHORA },
    );
    assert.equal(sinObra.lista, false);
    assert.ok(sinObra.motivos.includes('sin_obra'));

    const sinAlm = evaluarFacturaListaConfirmar(
      pendienteLimpio({ ubicacion_destino_id: '' }),
      { ahora: AHORA },
    );
    assert.equal(sinAlm.lista, false);
    assert.ok(sinAlm.motivos.includes('sin_almacen'));
  });

  it('alertas de lectura (precio 0) exigen revisión', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({
        extracted: extractedLimpio({
          items: [{ description: 'Melamina', quantity: 4, unit_price: 0 }],
        }),
      }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('alertas_lectura'));
  });

  it('revisión manual autorizada anula las alertas de lectura, no el resto', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({
        extracted: extractedLimpio({
          items: [{ description: 'Melamina', quantity: 1, unit_price: 1500 }],
          revision_manual: {
            por_user_id: 'u1',
            at: '2026-12-18T12:00:00.000Z',
          },
        }),
        requiere_revision: true,
      }),
      { ahora: AHORA },
    );
    assert.equal(r.motivos.includes('alertas_lectura'), false);
    assert.equal(r.lista, true);
  });

  it('nota de entrega no está lista para confirmar', () => {
    const r = evaluarFacturaListaConfirmar(
      pendienteLimpio({
        extracted: extractedLimpio({
          document_kind: 'nota_entrega_telegram',
          total_amount: 0,
          items: [{ description: 'Arena', quantity: 3, unit_price: 0 }],
        }),
      }),
      { ahora: AHORA },
    );
    assert.equal(r.lista, false);
    assert.ok(r.motivos.includes('nota_entrega'));
    assert.equal(r.motivos.includes('monto_cero'), false);
  });

  it('falta moneda o forma de pago exige revisión', () => {
    const sinMoneda = evaluarFacturaListaConfirmar(
      pendienteLimpio({ extracted: extractedLimpio({ moneda: null }) }),
      { ahora: AHORA },
    );
    assert.ok(sinMoneda.motivos.includes('sin_moneda'));

    const sinPago = evaluarFacturaListaConfirmar(
      pendienteLimpio({ extracted: extractedLimpio({ condicion_pago: null }) }),
      { ahora: AHORA },
    );
    assert.ok(sinPago.motivos.includes('sin_forma_pago'));
  });
});

describe('cola: filtrar y contar listas vs revisión', () => {
  const mezcla: PendienteParaListaConfirmar[] = [
    pendienteLimpio({ id: 'ok-1' }),
    pendienteLimpio({ id: 'ok-2', extracted: extractedLimpio({ invoice_number: 'F-1002' }) }),
    pendienteLimpio({
      id: 'mala-fecha',
      extracted: extractedLimpio({ invoice_number: 'F-2020', date: '2020-01-01' }),
    }),
    pendienteLimpio({
      id: 'mala-prov',
      extracted: extractedLimpio({ invoice_number: 'F-DEMO', supplier_name: 'DEMOSTRACION' }),
    }),
    pendienteLimpio({
      id: 'dup-a',
      extracted: extractedLimpio({ invoice_number: 'DUP-1' }),
    }),
    pendienteLimpio({
      id: 'dup-b',
      extracted: extractedLimpio({ invoice_number: 'DUP-1' }),
    }),
    { id: 'error-1', estado: 'error', extracted: extractedLimpio({ invoice_number: 'E-1' }) },
    { id: 'proc-1', estado: 'procesando', extracted: null },
    pendienteLimpio({
      id: 'dup-estado',
      estado: 'duplicado',
      extracted: extractedLimpio({ invoice_number: 'F-DUPEST' }),
    }),
  ];

  it('arma claves duplicadas por RIF + número', () => {
    const dups = clavesDuplicadasEnCola(mezcla);
    assert.ok(dups.has('J-12345678-9|dup-1'));
    assert.equal(dups.has('J-12345678-9|f-1001'), false);
  });

  it('cuenta 2 listas y el resto extraído o en error como revisión', () => {
    const r = resumirColaListaConfirmar(mezcla, { ahora: AHORA });
    assert.equal(r.extraido, 6);
    assert.equal(r.listas, 2);
    assert.equal(r.revision, 5);
  });

  it('filtra la pestaña Listas para confirmar solo con las limpias', () => {
    const listas = filtrarPendientesColaConfirmar(mezcla, 'listas', { ahora: AHORA });
    assert.deepEqual(
      listas.map((p) => p.id).sort(),
      ['ok-1', 'ok-2'],
    );
    const revision = filtrarPendientesColaConfirmar(mezcla, 'revision', { ahora: AHORA });
    const ids = revision.map((p) => p.id);
    assert.ok(ids.includes('mala-fecha'));
    assert.ok(ids.includes('mala-prov'));
    assert.ok(ids.includes('dup-a'));
    assert.ok(ids.includes('dup-b'));
    assert.ok(ids.includes('error-1'));
    assert.equal(ids.includes('ok-1'), false);
    assert.equal(ids.includes('proc-1'), false);
    assert.equal(ids.includes('dup-estado'), false);
    assert.equal(
      filtrarPendientesColaConfirmar(mezcla, 'listas', { ahora: AHORA }).some(
        (p) => p.id === 'dup-estado' || p.estado === 'duplicado',
      ),
      false,
    );
    assert.equal(filtrarPendientesColaConfirmar(mezcla, 'todas').length, mezcla.length);
  });

  it('las evaluaciones de la cola marcan ambos duplicados', () => {
    const evals = evaluacionesColaListaConfirmar(mezcla, { ahora: AHORA });
    assert.ok(evals.get('dup-a')?.motivos.includes('duplicado'));
    assert.ok(evals.get('dup-b')?.motivos.includes('duplicado'));
    assert.equal(evals.get('ok-1')?.lista, true);
    assert.equal(evals.get('dup-estado')?.lista, false);
    assert.ok(evals.get('dup-estado')?.motivos.includes('duplicado'));
  });
});

describe('Facturas del canal — pestaña Listas para confirmar', () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(dir, '../../components/contabilidad/FacturasCanalClient.tsx'), 'utf8');

  it('expone la pestaña con el contador y no auto-confirma', () => {
    assert.match(src, /Listas para confirmar|ETIQUETA_COLA_LISTAS/);
    assert.match(src, /filtrarPendientesColaConfirmar/);
    assert.match(src, /filaEnBandejaCanal/);
    assert.match(src, /Duplicados/);
    assert.match(src, /En cola/);
    assert.doesNotMatch(src, /confirmarCompraDesdeCanal\(/);
    assert.doesNotMatch(src, /autoConfirmar/);
    assert.match(src, /Registrar compra/);
    assert.match(src, /Duplicado · no crea compra/);
  });

  it('el módulo de decisión documenta que nunca confirma solo', () => {
    const logic = readFileSync(join(dir, 'facturaCanalListaConfirmar.ts'), 'utf8');
    assert.match(logic, /Nunca confirma sola/);
    assert.equal(ETIQUETA_COLA_LISTAS, 'Listas para confirmar');
    assert.equal(esEstadoExtraido('extraido'), true);
    assert.equal(esEstadoExtraido('error'), false);
  });
});
