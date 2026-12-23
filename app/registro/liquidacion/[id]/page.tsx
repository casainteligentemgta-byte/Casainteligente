import { Suspense } from 'react';
import LiquidacionFirmarClient from './LiquidacionFirmarClient';

export const metadata = {
  title: 'Liquidación',
};

export default function LiquidacionEnlacePage({ params }: { params: { id: string } }) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-zinc-50 text-sm text-zinc-500">
          Cargando liquidación…
        </main>
      }
    >
      <LiquidacionFirmarClient liquidacionId={params.id} />
    </Suspense>
  );
}
