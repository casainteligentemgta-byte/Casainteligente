import { Suspense } from 'react';
import FeriadosConfig from '@/components/rrhh/asistenciaFacial/FeriadosConfig';

export const metadata = { title: 'Feriados y horas extra | RRHH' };

export default function Page({ searchParams }: { searchParams: { entidad_id?: string } }) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando…</p>}>
      <FeriadosConfig entidadInicial={searchParams.entidad_id ?? null} />
    </Suspense>
  );
}
