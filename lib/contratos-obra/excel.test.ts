import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  generarPlantillaContratoObraXlsx,
  parseExcelContratoObra,
} from '@/lib/contratos-obra/excel';
import { zipArchivos } from '@/lib/contratos-obra/zip';

describe('excel contrato obra determinada', () => {
  it('la plantilla descargable trae un calificado y un ayudante', () => {
    const buf = generarPlantillaContratoObraXlsx();
    const r = parseExcelContratoObra(buf, 'plantilla.xlsx');
    assert.equal(r.filas.length, 2);
    assert.equal(r.filas[0]!.categoria, 'CALIFICADO');
    assert.equal(r.filas[1]!.categoria, 'AYUDANTE');
    assert.equal(r.filas[0]!.errores.length, 0);
    assert.equal(r.filas[1]!.errores.length, 0);
    assert.equal(r.filas[0]!.nombre, 'Pedro José');
    assert.equal(r.filas[1]!.apellido, 'González Díaz');
  });

  it('acepta CSV con las mismas columnas', () => {
    const csv = [
      'nombre,apellido,cédula,WhatsApp,email,nacionalidad,sexo,estado civil,domicilio,oficio,número y nivel en el tabulador,categoría,tareas del oficio,conocimientos técnicos,fecha de inicio,si trabajó antes en el mismo oficio,salario básico diario en Bs',
      'Ana,López,V-20111222,0412-1112233,ana@example.com,venezolana,F,Soltera,Pampatar,AYUDANTE,2.1 / 2,AYUDANTE,Apoyo,EPP,2026-08-04,no,1800',
    ].join('\n');
    const r = parseExcelContratoObra(new TextEncoder().encode(csv).buffer as ArrayBuffer, 'lote.csv');
    assert.equal(r.filas.length, 1);
    assert.equal(r.filas[0]!.categoria, 'AYUDANTE');
    assert.equal(r.filas[0]!.nombre, 'Ana');
    assert.equal(r.filas[0]!.errores.length, 0);
  });

  it('no convierte WhatsApp +58 000… ni tabulador a fechas en CSV', () => {
    const csv = [
      'nombre,apellido,cédula,WhatsApp,email,nacionalidad,sexo,estado civil,domicilio,oficio,número y nivel en el tabulador,categoría,tareas del oficio,conocimientos técnicos,fecha de inicio,si trabajó antes en el mismo oficio,salario básico diario en Bs',
      'María Elena,Prueba Ayudante,V-00000002,+58 0000000002,maria.prueba.e2e@example.com,venezolana,F,Soltera,Pampatar,AYUDANTE,2.1 / 2,AYUDANTE,Apoyo,EPP,2026-12-16,sí,1800',
    ].join('\n');
    const r = parseExcelContratoObra(new TextEncoder().encode(csv).buffer as ArrayBuffer, 'lote.csv');
    assert.equal(r.filas.length, 1);
    assert.equal(r.filas[0]!.whatsapp, '580000000002');
    assert.equal(r.filas[0]!.tabuladorNumero, '2.1');
    assert.equal(r.filas[0]!.tabuladorNivel, '2');
    assert.equal(r.filas[0]!.errores.length, 0);
  });
});

describe('zip de PDFs', () => {
  it('arma un ZIP con firma PK', () => {
    const z = zipArchivos([
      { nombre: 'a.pdf', datos: Buffer.from('%PDF-1.4 fake') },
      { nombre: 'b.pdf', datos: Buffer.from('%PDF-1.4 fake2') },
    ]);
    assert.equal(z.subarray(0, 2).toString(), 'PK');
    assert.ok(z.length > 40);
  });
});
