import { Suspense } from 'react';
import BeneficiosConfianzaClient from '@/components/rrhh/BeneficiosConfianzaClient';

export const dynamic = 'force-dynamic';

export default function BeneficiosConfianzaPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0a0f] p-6 text-sm text-zinc-400">Cargando…</div>}>
      <BeneficiosConfianzaClient />
    </Suspense>
  );
}
