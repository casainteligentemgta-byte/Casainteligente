import ControlObraPublico from '@/components/control-obra/ControlObraPublico';

export const metadata = {
  title: 'Valuación de obra',
  description: 'Vista pública de solo lectura de Ejecución y Control de Obra.',
};

export default function ControlObraPublicoPage({ params }: { params: { token: string } }) {
  return <ControlObraPublico token={params.token} />;
}
