import { Suspense } from 'react';
import NominaOficinaClient from '@/components/rrhh/nomina/NominaOficinaClient';

export const metadata = {
  title: 'Nómina de oficina | RRHH',
  description: 'Nómina del personal de oficina (LOTTT): salario, cestaticket, complemento, deducciones y aportes.',
};

export default function NominaOficinaPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando…</p>}>
      <NominaOficinaClient />
    </Suspense>
  );
}
