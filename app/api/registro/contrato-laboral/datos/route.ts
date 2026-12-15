import { NextResponse } from 'next/server';
import { regenerarPdfContratoObra } from '@/lib/contratos-obra/generar';
import { ESTADO_CONTRATO_OBRA, type DatosTrabajadorContrato } from '@/lib/contratos-obra/tipos';
import { contratoPorEnlace } from '../_token';

export const runtime = 'nodejs';

const CAMPOS_EDITABLES = [
  'domicilio',
  'estadoCivil',
  'nacionalidad',
  'sexo',
  'email',
  'whatsapp',
] as const;

export async function POST(req: Request) {
  const v = await contratoPorEnlace(req);
  if (!v.ok) return v.response;

  let body: { datos?: Partial<DatosTrabajadorContrato> };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const { data: row } = await v.admin.client
    .from('ci_contratos_empleado_obra')
    .select('datos_trabajador,estado_contrato')
    .eq('id', v.contratoId)
    .maybeSingle();
  const actual = ((row as unknown as { datos_trabajador?: DatosTrabajadorContrato } | null)
    ?.datos_trabajador ?? {}) as DatosTrabajadorContrato;
  const merged = { ...actual };
  for (const k of CAMPOS_EDITABLES) {
    if (body.datos && k in body.datos && body.datos[k] != null) {
      (merged as Record<string, unknown>)[k] = body.datos[k];
    }
  }

  const estado = String(
    (row as unknown as { estado_contrato?: string } | null)?.estado_contrato ?? '',
  );
  if (
    estado === ESTADO_CONTRATO_OBRA.FIRMADO_POR_TRABAJADOR ||
    estado === ESTADO_CONTRATO_OBRA.CONTRAFIRMADO ||
    estado === 'aceptado_digital' ||
    estado === 'firmado_y_archivado'
  ) {
    return NextResponse.json({ error: 'El contrato ya fue firmado; pida corrección a RRHH.' }, { status: 409 });
  }

  const { error } = await v.admin.client
    .from('ci_contratos_empleado_obra')
    .update({
      datos_trabajador: merged,
      estado_contrato:
        estado === ESTADO_CONTRATO_OBRA.CORRECCION_SOLICITADA ? ESTADO_CONTRATO_OBRA.VISTO : estado,
    } as never)
    .eq('id', v.contratoId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await v.admin.client
    .from('ci_empleados')
    .update({
      estado_civil: merged.estadoCivil || null,
      nacionalidad: merged.nacionalidad || null,
      domicilio_declarado: merged.domicilio || null,
      direccion_habitacion: merged.domicilio || null,
      email: merged.email || null,
      celular: merged.whatsapp || null,
    } as never)
    .eq('id', v.empleadoId);

  const regen = await regenerarPdfContratoObra(v.admin.client, v.contratoId);
  if ('error' in regen) {
    console.warn('[contrato datos] regenerar pdf', regen.error);
  }

  return NextResponse.json({ ok: true, datos_trabajador: merged });
}
