import SindicatoVista from '@/components/rrhh/asistenciaFacial/SindicatoVista';

export const metadata = { title: 'Consulta del sindicato', robots: { index: false, follow: false } };

export default function Page({ params }: { params: { token: string } }) {
  return <SindicatoVista token={params.token} />;
}
