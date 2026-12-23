import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  digitosCedula,
  entradasDesdeHoja,
  normalizarFecha,
  validarRegistro,
} from './registroTrabajadores';

const cat = {
  entidades: [{ id: 'e1', nombre: 'DIMAQUINAS' }],
  proyectos: [{ id: 'p1', nombre: 'Obra Flamboyant', entidad_id: 'e1' }],
};

test('obrero válido: código, nivel y valores por defecto', () => {
  const v = validarRegistro(
    { nombre: 'Pedro Pérez', cedula: 'V-12.345.678', cargo_codigo: '5,1', entidad: 'dimaquinas', obra: 'Obra Flamboyant', fecha_ingreso: '07/01/2026' },
    cat,
  );
  assert.deepEqual(v.errores, []);
  assert.equal(v.cedula, 'V-12345678');
  assert.equal(v.cargo?.nivel, 5);
  assert.equal(v.modalidad, 'paquete');
  assert.equal(v.frecuencia_pago, 'semanal');
  assert.equal(v.fecha_ingreso, '2026-01-07');
  assert.equal(v.entidad_id, 'e1');
});

test('código de cargo obligatorio y cédula con E', () => {
  const v = validarRegistro({ nombre: 'Ana', cedula: 'E-81234567', entidad: 'DIMAQUINAS', fecha_ingreso: '2026-01-07' }, cat);
  assert.ok(v.errores.some((e) => e.includes('código de cargo')));
  assert.equal(v.cedula, 'E-81234567');
});

test('oficina: cargo y salario mensual, quincenal y ley por defecto', () => {
  const v = validarRegistro(
    { nombre: 'Carla Díaz', cedula: 'V-9999999', tipo: 'oficina', cargo_oficina: 'Contadora', entidad: 'DIMAQUINAS', fecha_ingreso: '2026-02-01', salario_mensual: '1.500,50' },
    cat,
  );
  assert.deepEqual(v.errores, []);
  assert.equal(v.frecuencia_pago, 'quincenal');
  assert.equal(v.modalidad, 'ley');
  assert.equal(v.salario_mensual, 1500.5);
});

test('fechas y comparación de cédulas sin letra', () => {
  assert.equal(normalizarFecha('31/02/2026'), '');
  assert.equal(normalizarFecha('2026-03-04'), '2026-03-04');
  assert.equal(digitosCedula('13848186'), digitosCedula('V-13.848.186'));
});

test('lectura de la hoja por encabezados', () => {
  const [e] = entradasDesdeHoja([
    {
      'Nombre completo': 'Pedro',
      'Cédula': 'V-1',
      'Tipo (obrero/oficina)': 'obrero',
      'Código de cargo': '2.1',
      'Entidad empleadora': 'DIMAQUINAS',
      'Teléfono de emergencia': '0412',
      'Contacto de emergencia': 'María',
      'Tipo de cuenta': 'ahorro',
      'Número de cuenta': '0134',
      'Fecha de ingreso': '07/01/2026',
    },
  ]);
  assert.equal(e?.cargo_codigo, '2.1');
  assert.equal(e?.tipo, 'obrero');
  assert.equal(e?.contacto_emergencia_telefono, '0412');
  assert.equal(e?.contacto_emergencia_nombre, 'María');
  assert.equal(e?.tipo_cuenta, 'ahorro');
  assert.equal(e?.numero_cuenta, '0134');
});

test('código terminado en 0 convertido por Excel se detecta con el nombre del cargo', () => {
  const v = validarRegistro(
    { nombre: 'Luis Pérez', cedula: 'V-11111111', cargo_codigo: '2.1', cargo_oficina: 'AYUDANTE', entidad: 'DIMAQUINAS', fecha_ingreso: '2026-01-07' },
    cat,
  );
  assert.deepEqual(v.errores, []);
  const w = validarRegistro(
    { nombre: 'Luis Pérez', cedula: 'V-11111111', cargo_codigo: '2.1', cargo_oficina: 'NO EXISTE XYZ', entidad: 'DIMAQUINAS', fecha_ingreso: '2026-01-07' },
    cat,
  );
  assert.deepEqual(w.errores, []);
});

test('obrero sin código pero con nombre oficial del cargo', () => {
  const v = validarRegistro(
    { nombre: 'Luis Pérez', cedula: 'V-11111111', cargo_oficina: 'AYUDANTE', entidad: 'DIMAQUINAS', fecha_ingreso: '2026-01-07' },
    cat,
  );
  assert.equal(v.cargo?.codigo, '2.1');
  assert.ok(!v.errores.some((e) => e.includes('código de cargo')));
});
