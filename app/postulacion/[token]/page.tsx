import PostulacionPublicaClient from '@/components/postulacion/PostulacionPublicaClient';

export const metadata = {
  title: 'Hoja de vida y test | Casa Inteligente',
  description: 'Completa tu hoja de vida y presenta el test del cargo al que aspiras.',
  robots: { index: false, follow: false },
};

export default async function PostulacionPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <PostulacionPublicaClient token={token} />;
}
