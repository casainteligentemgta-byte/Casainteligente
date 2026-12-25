'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ClipboardList, FileText, QrCode, UserRound, Users, CalendarCheck, Wallet, Briefcase } from 'lucide-react';
import { hrefListaContratosExpress } from '@/lib/talento/hrefListaContratosExpress';
import { leerProyectoRrhhContexto } from '@/lib/rrhh/proyectoRrhhContexto';
import { hrefCaptacion, hrefRrhhHub, hrefSolicitudPersonalObrero } from '@/lib/rrhh/hrefSolicitudPersonal';

type Props = {
  proyectoModuloId?: string | null;
  className?: string;
};

export const rrhhSubnavBtnClass =
  'inline-flex w-full min-h-[2.75rem] items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-center text-xs font-semibold leading-tight';

function btnActivo(activo: boolean, base: string, on: string) {
  return `${rrhhSubnavBtnClass} ${activo ? on : base}`;
}

/** Acciones del flujo RRHH de obra (solicitud, captación, candidatos, contratos, nómina). */
export default function RrhhSubnavEnlaces({ proyectoModuloId = null, className = '' }: Props) {
  const path = usePathname();
  const search = useSearchParams();
  const mod = proyectoModuloId?.trim() || leerProyectoRrhhContexto() || null;
  const hrefSolicitar = hrefSolicitudPersonalObrero({ proyectoModuloId: mod });
  const hrefCandidatos = hrefRrhhHub({ proyectoModuloId: mod, vista: 'candidatos' });
  const hrefContratos = hrefListaContratosExpress({ proyectoModuloId: mod });
  const hrefNomina = mod
    ? `/rrhh/nomina?proyecto_modulo=${encodeURIComponent(mod)}`
    : '/rrhh/nomina';
  const hrefCapt = hrefCaptacion({ proyectoModuloId: mod });
  const hrefTrabajadores = mod
    ? `/rrhh/trabajadores?proyecto=${encodeURIComponent(mod)}`
    : '/rrhh/trabajadores';
  const hrefAsistencia = mod
    ? `/rrhh/asistencia?proyecto_id=${encodeURIComponent(mod)}`
    : '/rrhh/asistencia';

  const activoOficina = path.startsWith('/rrhh/nomina-oficina');
  const enHub = path.startsWith('/rrhh/hojas-vida') && !path.includes('/archivo');
  const vista = (search.get('vista') ?? '').trim();
  const activoSolicitar = path.startsWith('/rrhh/solicitud-personal');
  const activoCandidatos = enHub && (vista === 'candidatos' || vista === '');
  const activoContratos =
    path.startsWith('/rrhh/contrato-trabajo-obrero') || path.startsWith('/rrhh/contratos-obra');
  const activoNomina = path.startsWith('/rrhh/nomina') && !activoOficina;
  const activoCaptacion = path.startsWith('/rrhh/captacion');
  const activoTrabajadores = path.startsWith('/rrhh/trabajadores');
  const activoAsistencia = path.startsWith('/rrhh/asistencia');

  return (
    <nav className={`grid grid-cols-3 gap-2 sm:grid-cols-8 ${className}`.trim()} aria-label="Acciones RRHH">
      <Link
        href={hrefSolicitar}
        className={btnActivo(
          activoSolicitar,
          'border-violet-400/40 bg-violet-950/35 text-violet-100 hover:bg-violet-900/50',
          'border-violet-300/70 bg-violet-600/45 text-white',
        )}
      >
        <ClipboardList className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Solicitar
      </Link>
      <Link
        href={hrefCapt}
        className={btnActivo(
          activoCaptacion,
          'border-fuchsia-400/40 bg-fuchsia-950/35 text-fuchsia-100 hover:bg-fuchsia-900/50',
          'border-fuchsia-300/70 bg-fuchsia-600/45 text-white',
        )}
      >
        <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Captación
      </Link>
      <Link
        href={hrefCandidatos}
        className={btnActivo(
          activoCandidatos,
          'border-sky-500/40 bg-sky-950/35 text-sky-100 hover:bg-sky-900/50',
          'border-sky-300/70 bg-sky-600/40 text-white',
        )}
      >
        <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Candidatos
      </Link>
      <Link
        href={hrefContratos}
        className={btnActivo(
          activoContratos,
          'border-amber-500/40 bg-amber-950/35 text-amber-100 hover:bg-amber-900/50',
          'border-amber-300/70 bg-amber-600/40 text-white',
        )}
      >
        <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Contratos
      </Link>
      <Link
        href={hrefNomina}
        className={btnActivo(
          activoNomina,
          'border-emerald-500/40 bg-emerald-950/35 text-emerald-100 hover:bg-emerald-900/50',
          'border-emerald-300/70 bg-emerald-600/40 text-white',
        )}
      >
        <Wallet className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Nómina
      </Link>
      <Link
        href="/rrhh/nomina-oficina"
        className={btnActivo(
          activoOficina,
          'border-sky-500/40 bg-sky-950/35 text-sky-100 hover:bg-sky-900/50',
          'border-sky-300/70 bg-sky-600/40 text-white',
        )}
      >
        <Briefcase className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Nómina oficina
      </Link>
      <Link href="/rrhh/conceptos-nomina" className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5">Conceptos</Link>
      <Link href="/rrhh/islr" className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5">ISLR</Link>
      <Link href="/rrhh/asientos-nomina" className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5">Asientos</Link>
      <Link href="/rrhh/papeles-trabajo" className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5">Papeles de trabajo</Link>
      <Link href="/rrhh/prestaciones" className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5">Prestaciones</Link>
      <Link href="/rrhh/vacaciones" className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5">Vacaciones</Link>
      <Link href="/rrhh/nominas-especiales" className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/5">Nóminas especiales</Link>
      <Link
        href={hrefTrabajadores}
        className={btnActivo(
          activoTrabajadores,
          'border-zinc-500/40 bg-zinc-900/50 text-zinc-100 hover:bg-zinc-800/60',
          'border-zinc-300/70 bg-zinc-600/40 text-white',
        )}
      >
        <Users className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Fichas
      </Link>
      <Link
        href={hrefAsistencia}
        className={btnActivo(
          activoAsistencia,
          'border-teal-500/40 bg-teal-950/35 text-teal-100 hover:bg-teal-900/50',
          'border-teal-300/70 bg-teal-600/40 text-white',
        )}
      >
        <CalendarCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Asistencia
      </Link>
    </nav>
  );
}
