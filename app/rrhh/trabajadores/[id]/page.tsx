import { Suspense } from 'react';
import FichaTrabajadorClient from '@/components/rrhh/trabajadores/FichaTrabajadorClient';

export const metadata = {
  title: 'Ficha del trabajador | RRHH',
  description: 'Datos, contratos, documentos, parafiscales y asistencia.',
};

export default function FichaTrabajadorPage({ params }: { params: { id: string } }) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando ficha…</p>}>
      <FichaTrabajadorClient empleadoId={params.id} />
    </Suspense>
  );
}
