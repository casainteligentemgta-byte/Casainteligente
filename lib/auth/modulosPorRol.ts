import type { Permiso, RolEmpresa } from '@/lib/auth/permisosCatalogo';
import { normalizarRolEmpresa } from '@/lib/auth/permisosCatalogo';

/** Identificadores de módulos visibles en la nav inferior. */
export type ModuloNavId =
  | 'inicio'
  | 'clientes'
  | 'productos'
  | 'presupuestos'
  | 'ventas'
  | 'entidades'
  | 'equipo'
  | 'proyectos'
  | 'domotica'
  | 'nexus'
  | 'legal'
  | 'rrhh'
  | 'almacen'
  | 'contabilidad'
  | 'cco'
  | 'agenda'
  | 'flota'
  | 'control_obra';

export type ModuloNavDef = {
  id: ModuloNavId;
  href: string;
  label: string;
};

/** Orden y rutas del dock (alineado a IOSNavBar). */
export const MODULOS_NAV: ModuloNavDef[] = [
  { id: 'inicio', href: '/', label: 'Inicio' },
  { id: 'clientes', href: '/clientes', label: 'Clientes' },
  { id: 'productos', href: '/productos', label: 'Productos' },
  { id: 'presupuestos', href: '/presupuestos', label: 'Presupuestos' },
  { id: 'entidades', href: '/configuracion/entidades', label: 'Entidades' },
  /** Equipo vive en cada proyecto (Control de obra → Equipo); el id se mantiene por roles. */
  { id: 'equipo', href: '/proyectos/modulo', label: 'Equipo' },
  { id: 'proyectos', href: '/proyectos/modulo', label: 'Proyectos' },
  { id: 'control_obra', href: '/control-obra', label: 'Ejecución' },
  { id: 'domotica', href: '/nexus/vision', label: 'CCTV' },
  { id: 'nexus', href: '/nexus', label: 'NetVision' },
  { id: 'legal', href: '/legal', label: 'Legal' },
  { id: 'rrhh', href: '/rrhh/hojas-vida', label: 'RRHH' },
  { id: 'almacen', href: '/almacen', label: 'Almacenes' },
  { id: 'contabilidad', href: '/contabilidad', label: 'Conta' },
  { id: 'agenda', href: '/agenda', label: 'Agenda' },
  { id: 'cco', href: '/contabilidad/cco', label: 'CCO' },
  { id: 'flota', href: '/flota', label: 'Flota' },
];

const MODULOS_POR_ROL: Record<RolEmpresa, ModuloNavId[]> = {
  admin: [
    'inicio',
    'clientes',
    'productos',
    'presupuestos',
    'ventas',
    'entidades',
    'proyectos',
    'control_obra',
    'domotica',
    'nexus',
    'rrhh',
    'almacen',
    'contabilidad',
    'agenda',
    'flota',
  ],
  pm_obra: [
    'inicio',
    'clientes',
    'presupuestos',
    /** Decisión del dueño (15-oct-2026): el PM arma, edita, imprime y cobra presupuestos, con costos. */
    'ventas',
    'proyectos',
    'control_obra',
    'domotica',
    'nexus',
    'almacen',
    'contabilidad',
    'agenda',
    'flota',
  ],
  contador: ['inicio', 'proyectos', 'contabilidad', 'agenda'],
  comprador: ['inicio', 'proyectos', 'almacen', 'contabilidad', 'agenda'],
  almacen_central: ['inicio', 'almacen', 'contabilidad', 'agenda', 'flota'],
  rrhh: ['inicio', 'rrhh', 'proyectos', 'entidades', 'agenda'],
  solo_lectura: ['inicio', 'proyectos', 'domotica', 'nexus', 'contabilidad', 'almacen', 'agenda'],
  /** Suegro / invitado: solo Control Contable de Obra (lectura). */
  cco_lectura: ['inicio', 'cco'],
};

/** Si no hay rol: solo inicio (evita menú completo a invitados sin asignar). */
const MODULOS_SIN_ROL: ModuloNavId[] = ['inicio'];

export function modulosParaRolesEmpresa(roles: string[]): Set<ModuloNavId> {
  const out = new Set<ModuloNavId>();
  let alguno = false;
  for (const raw of roles) {
    const norm = normalizarRolEmpresa(raw);
    if (!norm) continue;
    alguno = true;
    for (const m of MODULOS_POR_ROL[norm]) out.add(m);
  }
  if (!alguno) {
    for (const m of MODULOS_SIN_ROL) out.add(m);
  }
  return out;
}

/** Refuerzo por permiso (si el catálogo de acciones otorga acceso adicional). */
export function ampliarModulosPorPermisos(
  modulos: Set<ModuloNavId>,
  permisos: Iterable<string>,
): Set<ModuloNavId> {
  const set = new Set(modulos);
  const ps = new Set(permisos as Iterable<Permiso | string>);
  if (ps.has('admin.config') || ps.has('equipo.gestionar')) {
    set.add('entidades');
  }
  if (
    ps.has('compra.registrar') ||
    ps.has('compra.confirmar') ||
    ps.has('compra.verificar_fecha')
  ) {
    set.add('contabilidad');
  }
  if (ps.has('almacen.ingreso') || ps.has('almacen.despacho') || ps.has('almacen.cuarentena')) {
    set.add('almacen');
  }
  if (ps.has('procura.aprobar') || ps.has('procura.ejecutar_compra')) {
    set.add('contabilidad');
    set.add('proyectos');
  }
  if (ps.has('cco.ver') || ps.has('cco.editar')) {
    if (!set.has('contabilidad')) set.add('cco');
  }
  if (ps.has('flota.gestionar')) {
    set.add('flota');
  }
  if (ps.has('clientes.ver') || ps.has('clientes.editar') || ps.has('clientes.borrar')) {
    set.add('clientes');
  }
  if (ps.has('productos.ver')) {
    set.add('productos');
  }
  return set;
}

function esRutaCco(pathname: string): boolean {
  return (
    pathname === '/contabilidad/cco' ||
    pathname.startsWith('/contabilidad/cco/') ||
    pathname === '/contabilidad/vista-previa-cco' ||
    pathname.startsWith('/contabilidad/vista-previa-cco/')
  );
}

/** Prefijos de app cuyo acceso exige el módulo indicado (resto de rutas no se bloquea). */
const GATES_POR_RUTA: Array<{ modulo: ModuloNavId; match: (pathname: string) => boolean }> = [
  { modulo: 'clientes', match: (p) => p === '/clientes' || p.startsWith('/clientes/') },
  { modulo: 'presupuestos', match: (p) => p === '/presupuestos' || p.startsWith('/presupuestos/') },
  // /ventas es la pantalla de armar o editar un presupuesto (parte de Presupuestos). No tiene
  // botón propio en el menú, pero conserva su permiso: solo la abre quien tenga «ventas».
  { modulo: 'ventas', match: (p) => p === '/ventas' || p.startsWith('/ventas/') },
  { modulo: 'productos', match: (p) => p === '/productos' || p.startsWith('/productos/') },
  {
    modulo: 'proyectos',
    match: (p) => p === '/proyectos' || p.startsWith('/proyectos/'),
  },
  {
    modulo: 'control_obra',
    match: (p) =>
      (p === '/control-obra' || p.startsWith('/control-obra/')) &&
      p !== '/control-obra/demo' &&
      !p.startsWith('/control-obra/demo/') &&
      !p.startsWith('/control-obra/publico/'),
  },
  {
    modulo: 'entidades',
    match: (p) =>
      p.startsWith('/configuracion/entidades') ||
      p === '/entidades' ||
      p.startsWith('/entidades/') ||
      p.startsWith('/configuracion/telegram') ||
      p === '/configuracion',
  },
  {
    modulo: 'equipo',
    match: (p) =>
      p.startsWith('/configuracion/equipo') ||
      /\/proyectos\/modulo\/[^/]+\/control-obra\/equipo/.test(p),
  },
  {
    modulo: 'rrhh',
    match: (p) =>
      (p === '/rrhh' || p.startsWith('/rrhh/')) && !p.includes('reclutamiento') && !p.startsWith('/rrhh/registro'),
  },
  { modulo: 'almacen', match: (p) => p === '/almacen' || p.startsWith('/almacen/') },
  {
    modulo: 'contabilidad',
    match: (p) =>
      !esRutaCco(p) &&
      (p === '/contabilidad' || p.startsWith('/contabilidad/') || p.startsWith('/procura')),
  },
  { modulo: 'cco', match: (p) => esRutaCco(p) },
  { modulo: 'legal', match: (p) => p === '/legal' || p.startsWith('/legal/') },
  { modulo: 'agenda', match: (p) => p === '/agenda' || p.startsWith('/agenda/') },
  { modulo: 'flota', match: (p) => p === '/flota' || p.startsWith('/flota/') },
];

function esRutaInformes(pathname: string): boolean {
  return pathname === '/informes' || pathname.startsWith('/informes/');
}

/**
 * true = la ruta está permitida.
 * Rutas fuera del menú (admin, nexus, registro…) no se bloquean.
 */
export function hrefPermitidoPorModulos(pathname: string, modulos: Set<ModuloNavId>): boolean {
  if (
    pathname === '/' ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/nexus') ||
    pathname.startsWith('/registro')
  ) {
    return true;
  }

  // CCO: módulo dedicado o contabilidad completa.
  if (esRutaCco(pathname)) {
    return modulos.has('cco') || modulos.has('contabilidad');
  }

  // Informes: quien ve Conta o Almacén.
  if (esRutaInformes(pathname)) {
    return modulos.has('contabilidad') || modulos.has('almacen');
  }

  for (const gate of GATES_POR_RUTA) {
    if (!gate.match(pathname)) continue;
    return modulos.has(gate.modulo);
  }
  return true;
}
