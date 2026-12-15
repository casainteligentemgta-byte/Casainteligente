import { NextResponse } from 'next/server';
import { requireAlgunPermisoWeb } from '@/lib/auth/requirePermisoRoute';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { cargarEmpresa, cargarObra } from '@/lib/contratos-obra/mapearEntidadObra';
import {
  ETIQUETA_ESTADO_CONTRATO_OBRA,
  type DatosEmpresaContrato,
  type DatosObraContrato,
  type EstadoContratoObra,
} from '@/lib/contratos-obra/tipos';
import { buildUrlContratoTrabajador, urlPublicaDesdeRequest } from '@/lib/contratos-obra/urlPublica';
import { enlaceWhatsApp } from '@/lib/rrhh/cargaMasivaObreros';
import { mensajeWhatsappContratoObra } from '@/lib/contratos-obra/urlPublica';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWeb(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;

  const url = new URL(req.url);
  const proyectoId = url.searchParams.get('proyecto_id')?.trim() ?? '';
  const entidadId = url.searchParams.get('entidad_id')?.trim() ?? '';

  const { data: entidades } = await admin.client
    .from('ci_entidades')
    .select('id,nombre,nombre_comercial,rif')
    .order('nombre', { ascending: true })
    .limit(400);
  const { data: proyectos } = await admin.client
    .from('ci_proyectos')
    .select('id,nombre,nombre_proyecto,entidad_id')
    .order('created_at', { ascending: false })
    .limit(400);

  let empresa: DatosEmpresaContrato | null = null;
  let obra: DatosObraContrato | null = null;
  let contratos: unknown[] = [];
  if (proyectoId) {
    obra = await cargarObra(admin.client, proyectoId);
    const eid = entidadId || obra?.entidadId || '';
    if (eid) empresa = await cargarEmpresa(admin.client, eid);
    const { data: rows } = await admin.client
      .from('ci_contratos_empleado_obra')
      .select(
        'id,created_at,estado_contrato,categoria_contrato,token_aceptacion,token_aceptacion_expires_at,datos_trabajador,whatsapp_enviado_at,email_enviado_at,visto_at,correccion_mensaje,correccion_solicitada_at,firma_trabajador_at,contrafirma_at,storage_path_borrador,storage_path_firmado,empleado_id',
      )
      .eq('obra_id', proyectoId)
      .order('created_at', { ascending: false })
      .limit(500);
    const base = urlPublicaDesdeRequest(req);
    contratos = (rows ?? []).map((r) => {
      const row = r as unknown as Record<string, unknown>;
      const datos = (row.datos_trabajador ?? {}) as Record<string, string>;
      const token = String(row.token_aceptacion ?? '');
      const id = String(row.id);
      const urlAcept = token ? buildUrlContratoTrabajador(base, id, token) : null;
      const wa = datos.whatsapp || '';
      const nombre = `${datos.nombre ?? ''} ${datos.apellido ?? ''}`.trim();
      const estado = String(row.estado_contrato ?? 'generado') as EstadoContratoObra;
      return {
        ...row,
        nombre,
        cedula: datos.cedula ?? '',
        email: datos.email ?? '',
        whatsapp: wa,
        url_aceptacion: urlAcept,
        wa_me: urlAcept && wa ? enlaceWhatsApp(wa, mensajeWhatsappContratoObra({
          nombre,
          empresa: empresa?.razonSocial ?? '',
          obra: obra?.nombre ?? '',
          url: urlAcept,
        })) : null,
        estado_etiqueta: ETIQUETA_ESTADO_CONTRATO_OBRA[estado] ?? estado,
      };
    });
  }

  return NextResponse.json({
    entidades: (entidades ?? []).map((e) => {
      const row = e as unknown as {
        id?: string;
        nombre?: string | null;
        nombre_comercial?: string | null;
        rif?: string | null;
      };
      return {
        id: row.id ?? '',
        nombre: row.nombre ?? null,
        nombre_comercial: row.nombre_comercial ?? null,
        rif: row.rif ?? null,
        nombre_legal: row.nombre_comercial ?? row.nombre ?? null,
      };
    }),
    proyectos: proyectos ?? [],
    empresa,
    obra,
    contratos,
  });
}
