import { Suspense } from 'react';
import TrabajadoresListaClient from '@/components/rrhh/trabajadores/TrabajadoresListaClient';

export const metadata = {
  title: 'Trabajadores | RRHH',
  description: 'Listado de trabajadores con filtros por entidad, obra, estado y oficio.',
};

export default function RrhhTrabajadoresPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando trabajadores…</p>}>
      <TrabajadoresListaClient />
    </Suspense>
  );
}
