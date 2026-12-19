'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useModulosNavPermitidos } from '@/hooks/useModulosNavPermitidos';
import type { ModuloNavId } from '@/lib/auth/modulosPorRol';
import {
  esRutaRrhhActiva,
  guardarProyectoRrhhContexto,
  hrefRrhhMenuInferior,
  proyectoModuloIdDesdePathname,
} from '@/lib/rrhh/proyectoRrhhContexto';
import { hrefRrhhHub } from '@/lib/rrhh/hrefSolicitudPersonal';

type NavItem = {
  id: ModuloNavId;
  href: string;
  label: string;
  icon: (active: boolean) => React.ReactNode;
};

const navItems: NavItem[] = [
  {
    id: 'inicio',
    href: '/',
    label: 'Inicio',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"
          stroke={active ? '#007AFF' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={active ? 'rgba(0,122,255,0.1)' : 'none'}
        />
        <path
          d="M9 22V12h6v10"
          stroke={active ? '#007AFF' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'clientes',
    href: '/clientes',
    label: 'Clientes',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"
          stroke={active ? '#007AFF' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx="9"
          cy="7"
          r="4"
          stroke={active ? '#007AFF' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'productos',
    href: '/productos',
    label: 'Productos',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"
          stroke={active ? '#FF9500' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={active ? 'rgba(255,149,0,0.1)' : 'none'}
        />
      </svg>
    ),
  },
  {
    id: 'presupuestos',
    href: '/presupuestos',
    label: 'Presupuestos',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"
          stroke={active ? '#007AFF' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={active ? 'rgba(0,122,255,0.1)' : 'none'}
        />
      </svg>
    ),
  },
  {
    id: 'entidades',
    href: '/configuracion/entidades',
    label: 'Entidades',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M4 21h16M6 21V8l6-3 6 3v13M9 21v-5h6v5"
          stroke={active ? '#A78BFA' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={active ? 'rgba(167,139,250,0.15)' : 'none'}
        />
        <path d="M12 5v3" stroke={active ? '#A78BFA' : '#8E8E93'} strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'control_obra',
    href: '/control-obra',
    label: 'Ejecución',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M4 19V5h4l2 3h10v11a2 2 0 01-2 2H6a2 2 0 01-2-2z"
          stroke={active ? '#34C759' : '#8E8E93'}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={active ? 'rgba(52,199,89,0.12)' : 'none'}
        />
        <path
          d="M8 12h8M8 16h5"
          stroke={active ? '#34C759' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'proyectos',
    href: '/proyectos/modulo',
    label: 'Proyectos',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6"
          stroke={active ? '#F59E0B' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={active ? 'rgba(245,158,11,0.12)' : 'none'}
        />
      </svg>
    ),
  },
  {
    id: 'domotica',
    href: '/nexus/vision',
    label: 'CCTV',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        {/* Cámara CCTV / NetVision */}
        <rect
          x="3"
          y="6"
          width="12"
          height="9"
          rx="2"
          stroke={active ? '#06B6D4' : '#8E8E93'}
          strokeWidth="2"
          fill={active ? 'rgba(6,182,212,0.12)' : 'none'}
        />
        <circle
          cx="9"
          cy="10.5"
          r="2.25"
          stroke={active ? '#06B6D4' : '#8E8E93'}
          strokeWidth="2"
        />
        <path
          d="M15 9.5l5-2.5v7l-5-2.5v-2z"
          stroke={active ? '#06B6D4' : '#8E8E93'}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={active ? 'rgba(6,182,212,0.12)' : 'none'}
        />
        <path
          d="M7 18h4"
          stroke={active ? '#06B6D4' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'nexus',
    href: '/nexus',
    label: 'NetVision',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"
          stroke={active ? '#06B6D4' : '#8E8E93'}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={active ? 'rgba(6,182,212,0.12)' : 'none'}
        />
        <circle cx="12" cy="12" r="2.25" fill={active ? '#06B6D4' : '#8E8E93'} />
      </svg>
    ),
  },
  {
    id: 'legal',
    href: '/legal',
    label: 'Legal',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3v18M8 7h8M6 21h12M9 11l3 6 3-6"
          stroke={active ? '#FBBF24' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'rrhh',
    href: '/rrhh/hojas-vida',
    label: 'RRHH',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h6m-6 4h6m-6-8h6"
          stroke={active ? '#F472B6' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'almacen',
    href: '/almacen',
    label: 'Almacenes',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
          stroke={active ? '#FF2D55' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill={active ? 'rgba(255,45,85,0.1)' : 'none'}
        />
      </svg>
    ),
  },
  {
    id: 'contabilidad',
    href: '/contabilidad',
    label: 'Conta',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"
          stroke={active ? '#5856D6' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'agenda',
    href: '/agenda',
    label: 'Agenda',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <rect
          x="3"
          y="4"
          width="18"
          height="18"
          rx="2"
          stroke={active ? '#FF9500' : '#8E8E93'}
          strokeWidth="2"
          fill={active ? 'rgba(255,149,0,0.12)' : 'none'}
        />
        <path
          d="M16 2v4M8 2v4M3 10h18"
          stroke={active ? '#FF9500' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'cco',
    href: '/contabilidad/cco',
    label: 'CCO',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M4 19V5a2 2 0 012-2h9l5 5v11a2 2 0 01-2 2H6a2 2 0 01-2-2z"
          stroke={active ? '#5856D6' : '#8E8E93'}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={active ? 'rgba(88,86,214,0.12)' : 'none'}
        />
        <path
          d="M14 3v4h4M8 13h8M8 17h5"
          stroke={active ? '#5856D6' : '#8E8E93'}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    id: 'flota',
    href: '/flota',
    label: 'Flota',
    icon: (active: boolean) => (
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path
          d="M3 13h13l3-5h-7l-2 5H3z"
          stroke={active ? '#F59E0B' : '#8E8E93'}
          strokeWidth="2"
          strokeLinejoin="round"
          fill={active ? 'rgba(245,158,11,0.12)' : 'none'}
        />
        <circle cx="7" cy="17" r="2" stroke={active ? '#F59E0B' : '#8E8E93'} strokeWidth="2" />
        <circle cx="16" cy="17" r="2" stroke={active ? '#F59E0B' : '#8E8E93'} strokeWidth="2" />
      </svg>
    ),
  },

];

function navItemActive(pathname: string, href: string, tabQuery?: string | null): boolean {
  if (pathname === href) return true;
  if (href === '/') return false;
  if (href.startsWith('/rrhh')) return esRutaRrhhActiva(pathname, tabQuery);
  if (href === '/configuracion/entidades') {
    return (
      pathname.startsWith('/configuracion/entidades') ||
      pathname.startsWith('/entidades') ||
      pathname.startsWith('/configuracion/equipo')
    );
  }
  if (href === '/legal') {
    return pathname === '/legal' || pathname.startsWith('/legal/');
  }
  if (href === '/nexus/vision') {
    return pathname.startsWith('/nexus/vision');
  }
  if (href === '/nexus') {
    return pathname === '/nexus' || (pathname.startsWith('/nexus/') && !pathname.startsWith('/nexus/vision'));
  }
  // Armar o editar un presupuesto (/ventas) es parte de Presupuestos.
  if (href === '/presupuestos') {
    return pathname.startsWith('/presupuestos') || pathname === '/ventas' || pathname.startsWith('/ventas/');
  }
  if (href === '/contabilidad/cco') {
    return pathname === '/contabilidad/cco' || pathname.startsWith('/contabilidad/cco/');
  }
  return pathname.startsWith(href);
}

function colorActivo(label: string): string {
  if (label === 'Conta' || label === 'CCO') return '#5856D6';
  if (label === 'Almacenes') return '#FF2D55';
  if (label === 'Productos') return '#FF9500';
  if (label === 'Proyectos') return '#F59E0B';
  if (label === 'Ejecución') return '#34C759';
  if (label === 'CCTV' || label === 'NetVision' || label === 'Cámaras') return '#06B6D4';
  if (label === 'Entidades') return '#A78BFA';
  if (label === 'Legal') return '#FBBF24';
  if (label === 'RRHH') return '#F472B6';
  if (label === 'Flota') return '#F59E0B';
  return '#007AFF';
}

const HIDE_DELAY_MS = 900;

export default function IOSNavBar() {
  const pathname = usePathname() ?? '';
  const searchParams = useSearchParams();
  const tabQuery = searchParams.get('tab');
  const acceso = useModulosNavPermitidos();
  const [visible, setVisible] = useState(false);
  const [hrefRrhh, setHrefRrhh] = useState(() => hrefRrhhHub());
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Sincroniza el botón RRHH con la obra actual / última usada. */
  useEffect(() => {
    const fromPath = proyectoModuloIdDesdePathname(pathname);
    if (fromPath) guardarProyectoRrhhContexto(fromPath);
    setHrefRrhh(hrefRrhhMenuInferior(pathname));
  }, [pathname]);

  const itemsBase = useMemo(
    () =>
      navItems.map((item) =>
        item.id === 'rrhh' ? { ...item, href: hrefRrhh } : item,
      ),
    [hrefRrhh],
  );

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current) {
      clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const showBar = useCallback(() => {
    clearHideTimer();
    setVisible(true);
  }, [clearHideTimer]);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    hideTimer.current = setTimeout(() => setVisible(false), HIDE_DELAY_MS);
  }, [clearHideTimer]);

  useEffect(() => () => clearHideTimer(), [clearHideTimer]);

  let items = itemsBase;
  if (pathname.startsWith('/registro')) {
    items = itemsBase.filter((i) => i.id !== 'inicio');
  } else if (pathname.startsWith('/login') || pathname.startsWith('/auth')) {
    items = itemsBase.filter((i) => i.id === 'inicio');
  } else if (acceso.status === 'ready') {
    items = itemsBase.filter((i) => acceso.modulos.has(i.id));
  } else if (acceso.status === 'anon') {
    items = itemsBase.filter((i) => i.id === 'inicio');
  } else {
    // loading: barra casi completa, sin Legal (solo dueño / entitlement)
    items = itemsBase.filter((i) => i.id !== 'legal');
  }

  return (
    <>
      {/* Zona inferior: al pasar el cursor / tocar, revela el menú */}
      <div
        className="fixed bottom-0 left-0 right-0 z-[45] no-print"
        style={{ height: 28 }}
        aria-hidden
        onMouseEnter={showBar}
        onTouchStart={() => {
          showBar();
          clearHideTimer();
          hideTimer.current = setTimeout(() => setVisible(false), 2500);
        }}
      />

      <nav
        className="fixed bottom-0 left-0 right-0 z-50 safe-bottom no-print mx-auto max-w-lg px-2 pb-1 sm:max-w-3xl"
        onMouseEnter={showBar}
        onMouseLeave={scheduleHide}
        onTouchStart={showBar}
        onFocusCapture={showBar}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            scheduleHide();
          }
        }}
        style={{
          background: 'rgba(22, 22, 24, 0.82)',
          backdropFilter: 'blur(28px) saturate(180%)',
          WebkitBackdropFilter: 'blur(28px) saturate(180%)',
          borderRadius: '18px 18px 0 0',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderBottom: 'none',
          boxShadow: visible ? '0 -8px 32px rgba(0, 0, 0, 0.35)' : 'none',
          paddingBottom: 'env(safe-area-inset-bottom)',
          transform: visible ? 'translateY(0)' : 'translateY(calc(100% - 5px))',
          transition: 'transform 0.28s ease, box-shadow 0.28s ease',
          pointerEvents: visible ? 'auto' : 'none',
        }}
      >
        {/* Franja mínima visible cuando está oculto (atracción visual) */}
        {!visible ? (
          <div
            aria-hidden
            className="pointer-events-none mx-auto mb-0 h-1 w-10 rounded-full"
            style={{ background: 'rgba(255,255,255,0.28)' }}
          />
        ) : null}
        <div className="overflow-x-auto scrollbar-hide">
          <div className="flex min-w-max items-center gap-0.5 px-1 pb-1.5 pt-2">
            {items.map((item) => {
              const isActive = navItemActive(pathname, item.href, tabQuery);
              const activeColor = colorActivo(item.label);

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex flex-col items-center gap-1 min-w-[62px] py-1 px-1 transition-all duration-150 active:scale-90"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                  onClick={() => {
                    if (item.id === 'rrhh') {
                      const pid = proyectoModuloIdDesdePathname(pathname);
                      if (pid) guardarProyectoRrhhContexto(pid);
                    }
                    scheduleHide();
                  }}
                >
                  <div className="transition-transform duration-150">{item.icon(isActive)}</div>
                  <span
                    className="text-[10px] font-semibold tracking-tight"
                    style={{ color: isActive ? activeColor : '#8E8E93' }}
                  >
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </nav>
    </>
  );
}
