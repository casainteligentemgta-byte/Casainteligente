import ControlObraLive from '@/components/control-obra/ControlObraLive';

export const metadata = {
  title: 'Control de obra',
  description: 'Mediciones, fotos, parte diario y valuación.',
};

export default function ControlObraDetallePage({ params }: { params: { id: string } }) {
  return <ControlObraLive obraId={params.id} />;
}
