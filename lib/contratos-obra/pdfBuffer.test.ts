import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { bufferPdfContratoObra } from '@/lib/contratos-obra/pdfBuffer';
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
  repNombre: 'Luis Vicente',
  repCedula: 'V-13848186',
  repEstadoCivil: 'Casado',
  repCargo: 'DIRECTOR',
  repSexo: 'M',
  repNacionalidad: 'venezolano',
};

const obra: DatosObraContrato = {
  id: 'o1',
  nombre: 'Urbanización Los Robles',
  fasesTecnicas: 'estructura; acabados; instalaciones eléctricas; sanitarias; pintura',
  direccion: 'Av. Principal Los Robles, Pampatar',
  expedienteNumero: '2026-08-DIMA-ROBLES-0012',
  sindicato: 'SUTIC Nueva Esparta',
  actaConvenioFecha: '2026-08-17',
  entidadId: 'e1',
};

describe('PDF contrato obra determinada', () => {
  it('genera un PDF calificado (%PDF)', async () => {
    const trabajador: DatosTrabajadorContrato = {
      nombre: 'Pedro José',
      apellido: 'Pérez Rojas',
      cedula: 'V-12345678',
      whatsapp: '584141234567',
      email: 'pedro.perez@example.com',
      nacionalidad: 'venezolano',
      sexo: 'M',
      estadoCivil: 'Soltero',
      domicilio: 'Calle El Ángel, Porlamar',
      oficio: 'Albañil de 1ra',
      tabuladorNumero: '5.1',
      tabuladorNivel: '5',
      categoria: 'CALIFICADO',
      tareasOficio: 'Ejecutar muros, encofrados y acabados',
      conocimientosTecnicos: 'Lectura de planos',
      fechaInicio: '2026-08-04',
      trabajoAntesMismoOficio: false,
      salarioBasicoDiarioBs: 2500.5,
    };
    const buf = await bufferPdfContratoObra({ empresa, obra, trabajador, fechaFirmaIso: '2026-08-04' });
    assert.ok(buf.subarray(0, 4).toString() === '%PDF');
    const ayudante = await bufferPdfContratoObra({
      empresa,
      obra,
      trabajador: {
        ...trabajador,
        nombre: 'María Elena',
        apellido: 'González Díaz',
        cedula: 'V-25479932',
        sexo: 'F',
        estadoCivil: 'Soltera',
        nacionalidad: 'venezolana',
        oficio: 'AYUDANTE',
        categoria: 'AYUDANTE',
        tabuladorNumero: '2.1',
        tabuladorNivel: '2',
        salarioBasicoDiarioBs: 1800,
      },
      fechaFirmaIso: '2026-08-04',
    });
    assert.ok(ayudante.subarray(0, 4).toString() === '%PDF');
    try {
      mkdirSync('/opt/cursor/artifacts', { recursive: true });
      writeFileSync('/opt/cursor/artifacts/contrato-calificado-muestra.pdf', buf);
      writeFileSync('/opt/cursor/artifacts/contrato-ayudante-muestra.pdf', ayudante);
    } catch {
      /* CI sin /opt/cursor/artifacts */
    }
  });
});
