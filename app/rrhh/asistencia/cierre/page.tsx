import { Suspense } from 'react';
import CierreSemanalAsistencia from '@/components/rrhh/asistencia/CierreSemanalAsistencia';

export const metadata = {
  title: 'Cierre semanal de asistencia | RRHH',
  description: 'Resumen lun–dom para prefill de la nómina semanal de obra.',
};

function Inner({
  searchParams,
}: {
  searchParams: { obra_id?: string; proyecto_id?: string; semana?: string };
}) {
  return (
    <CierreSemanalAsistencia
      obraId={searchParams.obra_id}
      proyectoId={searchParams.proyecto_id}
      semanaInicial={searchParams.semana}
    />
  );
}

export default function CierreSemanalPage({
  searchParams,
}: {
  searchParams: { obra_id?: string; proyecto_id?: string; semana?: string };
}) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando cierre…</p>}>
      <Inner searchParams={searchParams} />
    </Suspense>
  );
}
