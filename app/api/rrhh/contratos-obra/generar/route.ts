import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { generarContratoObraDeterminada } from '@/lib/contratos-obra/generar';
import type { DatosTrabajadorContrato } from '@/lib/contratos-obra/tipos';
import { urlPublicaDesdeRequest } from '@/lib/contratos-obra/urlPublica';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: {
    proyecto_id?: string;
    entidad_id?: string;
    trabajadores?: DatosTrabajadorContrato[];
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const proyectoId = String(body.proyecto_id ?? '').trim();
  const filas = Array.isArray(body.trabajadores) ? body.trabajadores : [];
  if (!proyectoId) return NextResponse.json({ error: 'Elija la obra.' }, { status: 400 });
  if (!filas.length) return NextResponse.json({ error: 'No hay trabajadores para generar.' }, { status: 400 });
  if (filas.length > 80) return NextResponse.json({ error: 'Máximo 80 contratos por lote.' }, { status: 400 });

  const loteId = randomUUID();
  const base = urlPublicaDesdeRequest(req);
  const resultados: Array<{
    cedula: string;
    nombre: string;
    ok: boolean;
    contrato_id?: string;
    url?: string;
    error?: string;
  }> = [];

  for (let i = 0; i < filas.length; i++) {
    const t = filas[i]!;
    const nombre = `${t.nombre} ${t.apellido}`.trim();
    const out = await generarContratoObraDeterminada(admin.client, {
      proyectoId,
      entidadId: body.entidad_id,
      trabajador: t,
      publicBaseUrl: base,
      loteId,
      correlativo: i + 1,
      createdBy: acceso.userId,
    });
    if ('error' in out) {
      resultados.push({ cedula: t.cedula, nombre, ok: false, error: out.error });
      continue;
    }
    resultados.push({
      cedula: t.cedula,
      nombre,
      ok: true,
      contrato_id: out.contratoId,
      url: out.urlAceptacion,
    });
  }

  return NextResponse.json({
    lote_id: loteId,
    resultados,
    aviso: 'Los contratos se generaron. El envío por WhatsApp o correo NO es automático: revise el lote y pulse Enviar.',
  });
}
