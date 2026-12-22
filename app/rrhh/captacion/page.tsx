import { Suspense } from 'react';
import CaptacionPipelineClient from '@/components/rrhh/captacion/CaptacionPipelineClient';

export const metadata = {
  title: 'Captación y contratación | RRHH',
  description: 'Vacantes, postulaciones, documentos y aprobación de contratación por obra.',
};

export default function RrhhCaptacionPage() {
  return (
    <div className="min-h-screen bg-[#0a0a0f]">
      <Suspense fallback={<p className="p-8 text-sm text-zinc-500">Cargando captación…</p>}>
        <CaptacionPipelineClient />
      </Suspense>
    </div>
  );
}
