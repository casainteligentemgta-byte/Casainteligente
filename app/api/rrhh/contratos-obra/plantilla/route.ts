import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { generarPlantillaContratoObraXlsx } from '@/lib/contratos-obra/excel';

export const runtime = 'nodejs';

export async function GET() {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const buf = Buffer.from(generarPlantillaContratoObraXlsx());
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="plantilla-contratos-obra-determinada.xlsx"',
    },
  });
}
