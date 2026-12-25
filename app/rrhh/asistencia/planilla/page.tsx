import { Suspense } from 'react';
import PlanillaSemanal from '@/components/rrhh/asistenciaFacial/PlanillaSemanal';

export const metadata = { title: 'Planilla semanal de asistencia | RRHH' };

export default function Page({ searchParams }: { searchParams: { proyecto_id?: string } }) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando planilla…</p>}>
      <PlanillaSemanal proyectoIdInicial={searchParams.proyecto_id} />
    </Suspense>
  );
}
