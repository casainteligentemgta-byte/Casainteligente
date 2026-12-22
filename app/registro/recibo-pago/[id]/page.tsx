import { Suspense } from 'react';
import ReciboPagoFirmarClient from './ReciboPagoFirmarClient';

export const metadata = {
  title: 'Recibo de pago',
};

export default function ReciboPagoEnlacePage({ params }: { params: { id: string } }) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
          Cargando recibo…
        </main>
      }
    >
      <ReciboPagoFirmarClient reciboId={params.id} />
    </Suspense>
  );
}
