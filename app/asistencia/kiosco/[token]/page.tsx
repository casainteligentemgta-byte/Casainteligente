import KioscoAsistencia from '@/components/rrhh/asistenciaFacial/KioscoAsistencia';

export const metadata = {
  title: 'Kiosco de asistencia',
  manifest: '/asistencia-kiosco/manifest.webmanifest',
  robots: { index: false, follow: false },
};

export default function KioscoPage({ params }: { params: { token: string } }) {
  return <KioscoAsistencia token={params.token} />;
}
