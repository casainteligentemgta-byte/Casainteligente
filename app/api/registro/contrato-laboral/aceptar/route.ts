import { POST as firmarPost } from '../firmar/route';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Alias: la aceptación digital ahora exige firma, consentimiento y cédula. */
export async function POST(req: Request) {
  return firmarPost(req);
}
