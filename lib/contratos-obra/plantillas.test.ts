import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  bloquesContrato,
  frasesLegalesVerbatim,
  textoContratoLleno,
} from '@/lib/contratos-obra/plantillas';
import { articuloCiudadano, cargoDirectorGenero, esFemeninoContrato } from '@/lib/contratos-obra/genero';
import type { DatosEmpresaContrato, DatosObraContrato, DatosTrabajadorContrato } from '@/lib/contratos-obra/tipos';

const empresa: DatosEmpresaContrato = {
  id: 'e1',
  razonSocial: 'DIMAQUINAS',
  domicilio: 'Centro comercial Playa El Angel',
  sector: 'Playa El Angel',
  municipio: 'Maneiro',
  estado: 'Nueva Esparta',
  rif: 'J-12345678-9',
  rmOficina: 'Segundo',
  rmFecha: '2015-03-15',
  rmNumero: '12',
  rmTomo: '45-A',
  repNombre: 'Ana Ruiz',
  repCedula: 'V-11111111',
  repEstadoCivil: 'Casada',
  repCargo: 'DIRECTOR(A)',
  repSexo: 'F',
  repNacionalidad: 'venezolano(a)',
};

const obra: DatosObraContrato = {
  id: 'o1',
  nombre: 'Urbanización Los Robles',
  fasesTecnicas: 'estructura; acabados; instalaciones',
  direccion: 'Av. Principal, Pampatar',
  expedienteNumero: '2026-08-DIMA-ROBLES-0012',
  sindicato: 'SUTIC NE',
  actaConvenioFecha: '2026-08-17',
  entidadId: 'e1',
};

function trabajador(over: Partial<DatosTrabajadorContrato> = {}): DatosTrabajadorContrato {
  return {
    nombre: 'Pedro José',
    apellido: 'Pérez Rojas',
    cedula: 'V-12345678',
    whatsapp: '584141234567',
    email: 'pedro@example.com',
    nacionalidad: '',
    sexo: 'M',
    estadoCivil: 'Soltero',
    domicilio: 'Calle 1',
    oficio: 'Albañil de 1ra',
    tabuladorNumero: '5.1',
    tabuladorNivel: '5',
    categoria: 'CALIFICADO',
    tareasOficio: 'Muros y encofrados',
    conocimientosTecnicos: 'Lectura de planos',
    fechaInicio: '2026-08-04',
    trabajoAntesMismoOficio: false,
    salarioBasicoDiarioBs: 2500.5,
    ...over,
  };
}

describe('plantillas contrato obra determinada', () => {
  it('llena calificado con USD 115 y conserva el texto legal', () => {
    const t = textoContratoLleno({ empresa, obra, trabajador: trabajador() });
    assert.match(t, /USD 115,00/);
    assert.match(t, /115,00 USD/);
    assert.match(t, /Pedro José Pérez Rojas/);
    assert.match(t, /DIMAQUINAS/);
    assert.match(t, /Urbanización Los Robles/);
    assert.doesNotMatch(t, /\{\{[A-Z0-9_]+\}\}/);
    for (const frase of frasesLegalesVerbatim()) {
      assert.ok(t.includes(frase), frase);
    }
  });

  it('llena ayudante con USD 90', () => {
    const t = textoContratoLleno({
      empresa,
      obra,
      trabajador: trabajador({ categoria: 'AYUDANTE', oficio: 'AYUDANTE', tabuladorNumero: '2.1', tabuladorNivel: '2' }),
    });
    assert.match(t, /USD 90,00/);
    assert.match(t, /90,00 USD/);
    assert.match(t, /NOVENTA DÓLARES/);
  });

  it('usa formas femeninas en DIRECTOR(A), venezolano(a) y el ciudadano', () => {
    const t = textoContratoLleno({
      empresa,
      obra,
      trabajador: trabajador({
        nombre: 'María Elena',
        apellido: 'González',
        sexo: 'F',
        estadoCivil: 'Soltera',
        cedula: 'V-25479932',
      }),
    });
    assert.match(t, /DIRECTORA Ana Ruiz/);
    assert.match(t, /venezolana, mayor de edad, titular de la cédula de Identidad número V- 11111111/);
    assert.match(t, /la ciudadana María Elena González/);
    assert.match(t, /venezolana, mayor de edad, titular de la cédula de identidad número V- 25479932/);
  });

  it('parte cláusulas con encabezado en negrita', () => {
    const t = textoContratoLleno({ empresa, obra, trabajador: trabajador() });
    const b = bloquesContrato(t);
    assert.equal(b[0]?.tipo, 'titulo');
    assert.ok(b.some((x) => x.tipo === 'clausula' && x.heading?.startsWith('PRIMERA')));
    assert.ok(b.some((x) => x.tipo === 'clausula' && x.heading?.startsWith('SEXTA')));
  });
});

describe('género contrato', () => {
  it('detecta femenino por sexo o estado civil', () => {
    assert.equal(esFemeninoContrato({ sexo: 'F' }), true);
    assert.equal(esFemeninoContrato({ estadoCivil: 'Casada' }), true);
    assert.equal(esFemeninoContrato({ sexo: 'M', estadoCivil: 'Casada' }), false);
    assert.equal(articuloCiudadano(true), 'la ciudadana');
    assert.equal(cargoDirectorGenero('DIRECTOR(A)', true), 'DIRECTORA');
  });
});
