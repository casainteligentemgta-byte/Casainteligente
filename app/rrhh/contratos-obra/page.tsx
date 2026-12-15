import { Suspense } from 'react';
import ContratosObraClient from '@/components/rrhh/contratos-obra/ContratosObraClient';

export const metadata = {
  title: 'Contratos por obra determinada | Casa Inteligente',
  description: 'Contrato Individual de Trabajo por Obra Determinada (CALIFICADO / AYUDANTE).',
};

export default function ContratosObraPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0A0A0F] px-4 py-10 text-center text-sm text-zinc-500">Cargando…</div>
      }
    >
      <ContratosObraClient />
    </Suspense>
  );
}
