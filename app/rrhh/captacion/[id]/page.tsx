import { Suspense } from 'react';
import CaptacionCandidatoClient from '@/components/rrhh/captacion/CaptacionCandidatoClient';

export const metadata = {
  title: 'Candidato | Captación RRHH',
};

type Props = { params: { id: string } };

export default function RrhhCaptacionCandidatoPage({ params }: Props) {
  return (
    <div className="min-h-screen bg-[#0a0a0f]">
      <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando candidato…</p>}>
        <CaptacionCandidatoClient empleadoId={params.id} />
      </Suspense>
    </div>
  );
}
