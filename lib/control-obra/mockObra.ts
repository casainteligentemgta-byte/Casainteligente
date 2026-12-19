import type { LineaAvanceBruto } from '@/lib/control-obra/calcularAvance';

export type UnidadPartidaObra = 'UND' | 'ML' | 'M2' | 'PTO';

export type MockPartidaObra = {
  id: string;
  codigo: string;
  descripcion: string;
  unidad: UnidadPartidaObra;
  cantidad_contratada: number;
  precio_unitario: number;
  cantidad_acumulada: number;
  activa: boolean;
  disciplina: 'CCTV' | 'Cerco eléctrico' | 'Control de acceso' | 'Domótica';
};

export type MockObra = {
  id: string;
  proyecto_id: string | null;
  nombre: string;
  ubicacion: string;
  estado: 'planificacion' | 'en_ejecucion' | 'pausada' | 'finalizada';
  porcentaje_retencion: number;
  porcentaje_anticipo: number;
  es_muestra: boolean;
  token_publico: string;
};

export type MockMedicionHoy = LineaAvanceBruto & {
  partida_id: string;
  cantidad_medida: number;
};

/** Residencia en Los Palos Grandes — instalación típica Casa Inteligente. */
export const MOCK_OBRA: MockObra = {
  id: '11111111-1111-4111-8111-111111111111',
  proyecto_id: null,
  nombre: 'Residencia Los Palos Grandes',
  ubicacion: 'Los Palos Grandes, Caracas',
  estado: 'en_ejecucion',
  porcentaje_retencion: 10,
  porcentaje_anticipo: 20,
  es_muestra: false,
  token_publico: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};

/** Cimiento del flujo «Muestra sin costo»: showroom sin valuación neta de contrato. */
export const MOCK_OBRA_MUESTRA: MockObra = {
  id: '22222222-2222-4222-8222-222222222222',
  proyecto_id: null,
  nombre: 'Muestra showroom La Castellana',
  ubicacion: 'La Castellana, Caracas',
  estado: 'planificacion',
  porcentaje_retencion: 0,
  porcentaje_anticipo: 0,
  es_muestra: true,
  token_publico: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
};

export const MOCK_PARTIDAS: MockPartidaObra[] = [
  {
    id: 'p-cam-01',
    codigo: 'CAM-01',
    descripcion: 'Cámara IP 4MP PoE, lente 2.8 mm, IR 30 m',
    unidad: 'UND',
    cantidad_contratada: 12,
    precio_unitario: 180,
    cantidad_acumulada: 5,
    activa: true,
    disciplina: 'CCTV',
  },
  {
    id: 'p-cam-02',
    codigo: 'CAM-02',
    descripcion: 'NVR 8 canales 4K con HDD 4 TB',
    unidad: 'UND',
    cantidad_contratada: 1,
    precio_unitario: 420,
    cantidad_acumulada: 1,
    activa: true,
    disciplina: 'CCTV',
  },
  {
    id: 'p-ce-12',
    codigo: 'CE-12',
    descripcion: 'Cerco eléctrico 12 kV perimetral, aisladores y sirena',
    unidad: 'ML',
    cantidad_contratada: 80,
    precio_unitario: 22,
    cantidad_acumulada: 32,
    activa: true,
    disciplina: 'Cerco eléctrico',
  },
  {
    id: 'p-ca-03',
    codigo: 'CA-03',
    descripcion: 'Lector biométrico de huella y tarjeta Wiegand',
    unidad: 'UND',
    cantidad_contratada: 4,
    precio_unitario: 210,
    cantidad_acumulada: 1,
    activa: true,
    disciplina: 'Control de acceso',
  },
  {
    id: 'p-ca-04',
    codigo: 'CA-04',
    descripcion: 'Cerradura electromagnética 600 lb con botón de salida',
    unidad: 'UND',
    cantidad_contratada: 6,
    precio_unitario: 95,
    cantidad_acumulada: 2,
    activa: true,
    disciplina: 'Control de acceso',
  },
  {
    id: 'p-dom-02',
    codigo: 'DOM-02',
    descripcion: 'Relé inteligente iluminación (escenas y horario)',
    unidad: 'UND',
    cantidad_contratada: 20,
    precio_unitario: 38,
    cantidad_acumulada: 8,
    activa: true,
    disciplina: 'Domótica',
  },
  {
    id: 'p-p6',
    codigo: 'P6',
    descripcion: 'Punto de red Cat6a + PoE para cámara o control de acceso',
    unidad: 'PTO',
    cantidad_contratada: 16,
    precio_unitario: 45,
    cantidad_acumulada: 6,
    activa: true,
    disciplina: 'CCTV',
  },
  {
    id: 'p-m2-01',
    codigo: 'M2-01',
    descripcion: 'Canalización empotrada PVC para CCTV y domótica',
    unidad: 'M2',
    cantidad_contratada: 45,
    precio_unitario: 18,
    cantidad_acumulada: 12,
    activa: false,
    disciplina: 'Domótica',
  },
];

/** Mediciones de hoy ya confirmadas (base del demo, aparte de la cola offline). */
export const MOCK_MEDICIONES_HOY: MockMedicionHoy[] = [
  { partida_id: 'p-cam-01', cantidad_medida: 2, precio_unitario: 180 },
  { partida_id: 'p-ce-12', cantidad_medida: 8, precio_unitario: 22 },
];
