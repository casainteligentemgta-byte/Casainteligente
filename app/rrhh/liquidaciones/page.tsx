import { Suspense } from 'react';
import LiquidacionesListaClient from '@/components/rrhh/liquidaciones/LiquidacionesListaClient';

export const metadata = {
  title: 'Liquidaciones y paquetes | RRHH',
  description: 'Vacaciones, utilidades, prestaciones y liquidación por paquete por trabajador.',
};

export default function LiquidacionesPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando…</p>}>
      <LiquidacionesListaClient />
    </Suspense>
  );
}
