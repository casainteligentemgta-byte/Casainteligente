import { Suspense } from 'react';
import NominaConfianzaClient from '@/components/rrhh/NominaConfianzaClient';

export const dynamic = 'force-dynamic';

export default function NominaConfianzaPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0a0a0f] p-6 text-sm text-zinc-400">Cargando…</div>}>
      <NominaConfianzaClient />
    </Suspense>
  );
}
