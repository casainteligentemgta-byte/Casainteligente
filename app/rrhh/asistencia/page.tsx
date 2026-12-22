import { Suspense } from 'react';
import AsistenciaDiariaMobile from '@/components/rrhh/asistencia/AsistenciaDiariaMobile';

export const metadata = {
  title: 'Asistencia diaria | RRHH',
  description: 'Marca de asistencia por obra y fecha, con cola offline.',
};

function Inner({
  searchParams,
}: {
  searchParams: { obra_id?: string; proyecto_id?: string; fecha?: string };
}) {
  return (
    <AsistenciaDiariaMobile
      obraId={searchParams.obra_id}
      proyectoId={searchParams.proyecto_id}
      fechaInicial={searchParams.fecha}
    />
  );
}

export default function AsistenciaDiariaPage({
  searchParams,
}: {
  searchParams: { obra_id?: string; proyecto_id?: string; fecha?: string };
}) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando asistencia…</p>}>
      <Inner searchParams={searchParams} />
    </Suspense>
  );
}
