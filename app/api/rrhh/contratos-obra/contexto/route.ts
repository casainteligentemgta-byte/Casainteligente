import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';

export const runtime = 'nodejs';

/** PATCH: actualiza campos reutilizables de empresa (ci_entidades) u obra (ci_proyectos). */
export async function PATCH(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  let body: {
    entidad_id?: string;
    proyecto_id?: string;
    empresa?: Record<string, string>;
    obra?: Record<string, string>;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  if (body.entidad_id && body.empresa) {
    const e = body.empresa;
    const { data: cur } = await admin.client
      .from('ci_entidades')
      .select('registro_mercantil')
      .eq('id', body.entidad_id)
      .maybeSingle();
    const rm = {
      ...((cur as unknown as { registro_mercantil?: Record<string, unknown> } | null)
        ?.registro_mercantil ?? {}),
      circunscripcion: e.rmOficina,
      fecha: e.rmFecha,
      numero: e.rmNumero,
      tomo: e.rmTomo,
      domicilio_empresa: e.domicilio,
      domicilio_sector_registro: e.sector,
      domicilio_municipio_registro: e.municipio,
    };
    const { error } = await admin.client
      .from('ci_entidades')
      .update({
        nombre_comercial: e.razonSocial || undefined,
        domicilio_fiscal: e.domicilio || null,
        direccion_fiscal: e.domicilio || null,
        rif: e.rif || null,
        rep_legal_nombre: e.repNombre || null,
        rep_legal_cedula: e.repCedula || null,
        rep_legal_cargo: e.repCargo || null,
        rep_legal_estado_civil: e.repEstadoCivil || null,
        rep_legal_nacionalidad: e.repNacionalidad || null,
        rep_legal_genero: e.repSexo || null,
        municipio_fiscal: e.municipio || null,
        estado_fiscal: e.estado || null,
        registro_mercantil: rm,
      } as never)
      .eq('id', body.entidad_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (body.proyecto_id && body.obra) {
    const o = body.obra;
    const { error } = await admin.client
      .from('ci_proyectos')
      .update({
        fase_tecnica_contrato: o.fasesTecnicas || null,
        obra_ubicacion: o.direccion || null,
        expediente_obra: o.expedienteNumero || null,
        sindicato_convenio: o.sindicato || null,
        acta_convenio_fecha: o.actaConvenioFecha || null,
        entidad_id: body.entidad_id || undefined,
      } as never)
      .eq('id', body.proyecto_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const empresa = body.entidad_id ? await cargarEmpresa(admin.client, body.entidad_id) : null;
  const obra = body.proyecto_id ? await cargarObra(admin.client, body.proyecto_id) : null;
  return NextResponse.json({ ok: true, empresa, obra });
}
