import { Suspense } from 'react';
import ContratoLaboralFirmarClient from './ContratoLaboralFirmarClient';

export const metadata = {
  title: 'Contrato de trabajo',
};

export default function ContratoLaboralEnlacePage({ params }: { params: { id: string } }) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
          Cargando contrato…
        </main>
      }
    >
      <ContratoLaboralFirmarClient contratoId={params.id} />
    </Suspense>
  );
}
