import { Suspense } from 'react';
import LiquidacionTrabajadorClient from '@/components/rrhh/liquidaciones/LiquidacionTrabajadorClient';

export const metadata = {
  title: 'Liquidación del trabajador | RRHH',
};

export default function LiquidacionTrabajadorPage({ params }: { params: { empleadoId: string } }) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando…</p>}>
      <LiquidacionTrabajadorClient empleadoId={params.empleadoId} />
    </Suspense>
  );
}
