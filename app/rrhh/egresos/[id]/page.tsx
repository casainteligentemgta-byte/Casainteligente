import EgresoDetalleClient from '@/components/rrhh/egresos/EgresoDetalleClient';

export const metadata = { title: 'Liquidación final | RRHH' };

export default function EgresoDetallePage({ params }: { params: { id: string } }) {
  return <EgresoDetalleClient egresoId={params.id} />;
}
