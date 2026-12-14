import type { SupabaseClient } from '@supabase/supabase-js';
import { createProcurementDocumentSignedUrl } from '@/lib/almacen/procurementDocumentStorage';
import { rangoFechasPeriodo, type PeriodoCompras, type RangoFechas } from '@/lib/contabilidad/comprasFiltros';
import { redondearM3 } from '@/lib/camiones-granel/normalizarPlaca';
import { isoDiaCaracas } from '@/lib/camiones-granel/fechaCaracas';
import { filasACsv } from '@/lib/informes/csv';

export type FiltrosInformeCamiones = {
  periodo: PeriodoCompras;
  ref?: string;
  desde?: string;
  hasta?: string;
  proyectoId?: string | null;
  materialId?: string | null;
  proveedor?: string | null;
  placa?: string | null;
};

export type ViajeGranelInforme = {
  id: string;
  createdAt: string;
  fecha: string;
  proyectoId: string;
  obra: string;
  ubicacion: string;
  placa: string;
  material: string;
  materialId: string;
  m3: number;
  proveedor: string;
  fotoPlacaUrl: string | null;
  fotoCamionUrl: string | null;
  fotoMaterialUrl: string | null;
  recepcionCampoId: string | null;
  facturaVinculadaId: string | null;
};

export type GrupoInformeCamiones = {
  clave: string;
  etiqueta: string;
  viajes: number;
  m3: number;
};

export type InformeCamiones = {
  rango: RangoFechas | null;
  viajes: ViajeGranelInforme[];
  resumen: { viajes: number; m3: number };
  porMaterial: GrupoInformeCamiones[];
  porObra: GrupoInformeCamiones[];
  porProveedor: GrupoInformeCamiones[];
  porPlaca: GrupoInformeCamiones[];
  facetObras: Array<{ id: string; nombre: string }>;
  facetMateriales: Array<{ id: string; nombre: string }>;
  facetProveedores: string[];
  facetPlacas: string[];
};

type ViajeRow = {
  id: string;
  created_at: string;
  proyecto_id: string;
  ubicacion_id: string;
  placa: string;
  material_id: string;
  material_nombre: string;
  m3: number;
  proveedor_nombre: string;
  foto_placa_path: string;
  foto_camion_path: string;
  foto_material_path: string;
  recepcion_campo_id: string | null;
  factura_vinculada_id: string | null;
};

function agrupar(
  viajes: ViajeGranelInforme[],
  claveDe: (v: ViajeGranelInforme) => { clave: string; etiqueta: string },
): GrupoInformeCamiones[] {
  const map = new Map<string, GrupoInformeCamiones>();
  for (const v of viajes) {
    const { clave, etiqueta } = claveDe(v);
    const prev = map.get(clave) ?? { clave, etiqueta, viajes: 0, m3: 0 };
    prev.viajes += 1;
    prev.m3 = redondearM3(prev.m3 + v.m3);
    map.set(clave, prev);
  }
  return Array.from(map.values()).sort((a, b) => b.m3 - a.m3 || a.etiqueta.localeCompare(b.etiqueta, 'es'));
}

async function firmarFoto(
  supabase: SupabaseClient,
  path: string | null | undefined,
): Promise<string | null> {
  const p = String(path ?? '').trim();
  if (!p) return null;
  try {
    return await createProcurementDocumentSignedUrl(supabase, p, 3600);
  } catch {
    return null;
  }
}

export function resumirViajesGranel(viajes: ViajeGranelInforme[]): Pick<
  InformeCamiones,
  'resumen' | 'porMaterial' | 'porObra' | 'porProveedor' | 'porPlaca'
> {
  const m3 = redondearM3(viajes.reduce((s, v) => s + v.m3, 0));
  return {
    resumen: { viajes: viajes.length, m3 },
    porMaterial: agrupar(viajes, (v) => ({ clave: v.materialId, etiqueta: v.material })),
    porObra: agrupar(viajes, (v) => ({ clave: v.proyectoId, etiqueta: v.obra })),
    porProveedor: agrupar(viajes, (v) => ({
      clave: v.proveedor.toLowerCase(),
      etiqueta: v.proveedor || 'Sin proveedor',
    })),
    porPlaca: agrupar(viajes, (v) => ({ clave: v.placa, etiqueta: v.placa })),
  };
}

export async function cargarInformeCamiones(
  supabase: SupabaseClient,
  filtros: FiltrosInformeCamiones,
): Promise<InformeCamiones> {
  const rango = rangoFechasPeriodo(filtros.periodo, filtros.ref ?? '', {
    desde: filtros.desde,
    hasta: filtros.hasta,
  });

  let q = supabase
    .from('ci_viajes_granel')
    .select(
      'id, created_at, proyecto_id, ubicacion_id, placa, material_id, material_nombre, m3, proveedor_nombre, foto_placa_path, foto_camion_path, foto_material_path, recepcion_campo_id, factura_vinculada_id',
    )
    .order('created_at', { ascending: false })
    .limit(2000);

  if (rango) {
    q = q.gte('created_at', `${rango.desde}T00:00:00.000Z`).lte('created_at', `${rango.hasta}T23:59:59.999Z`);
  }
  if (filtros.proyectoId?.trim()) q = q.eq('proyecto_id', filtros.proyectoId.trim());
  if (filtros.materialId?.trim()) q = q.eq('material_id', filtros.materialId.trim());
  if (filtros.proveedor?.trim()) q = q.ilike('proveedor_nombre', `%${filtros.proveedor.trim()}%`);
  if (filtros.placa?.trim()) q = q.eq('placa', filtros.placa.trim().toUpperCase());

  const { data, error } = await q;
  if (error) {
    if (/ci_viajes_granel|does not exist|schema cache/i.test(error.message ?? '')) {
      return {
        rango,
        viajes: [],
        ...resumirViajesGranel([]),
        facetObras: [],
        facetMateriales: [],
        facetProveedores: [],
        facetPlacas: [],
      };
    }
    throw new Error(error.message);
  }

  const rows = (data ?? []) as ViajeRow[];
  const proyectoIds = Array.from(new Set(rows.map((r) => r.proyecto_id).filter(Boolean)));
  const ubicacionIds = Array.from(new Set(rows.map((r) => r.ubicacion_id).filter(Boolean)));

  const obras = new Map<string, string>();
  if (proyectoIds.length) {
    const { data: proy } = await supabase.from('ci_proyectos').select('id, nombre').in('id', proyectoIds);
    for (const p of proy ?? []) obras.set(String(p.id), String(p.nombre ?? 'Obra'));
  }
  const almacenes = new Map<string, string>();
  if (ubicacionIds.length) {
    const { data: ubis } = await supabase.from('inv_ubicaciones').select('id, nombre').in('id', ubicacionIds);
    for (const u of ubis ?? []) almacenes.set(String(u.id), String(u.nombre ?? 'Almacén'));
  }

  const viajes: ViajeGranelInforme[] = [];
  for (const r of rows) {
    const [fotoPlacaUrl, fotoCamionUrl, fotoMaterialUrl] = await Promise.all([
      firmarFoto(supabase, r.foto_placa_path),
      firmarFoto(supabase, r.foto_camion_path),
      firmarFoto(supabase, r.foto_material_path),
    ]);
    viajes.push({
      id: String(r.id),
      createdAt: String(r.created_at),
      fecha: isoDiaCaracas(String(r.created_at)),
      proyectoId: String(r.proyecto_id),
      obra: obras.get(String(r.proyecto_id)) ?? 'Obra',
      ubicacion: almacenes.get(String(r.ubicacion_id)) ?? 'Almacén',
      placa: String(r.placa),
      material: String(r.material_nombre || 'Material'),
      materialId: String(r.material_id),
      m3: redondearM3(Number(r.m3) || 0),
      proveedor: String(r.proveedor_nombre || ''),
      fotoPlacaUrl,
      fotoCamionUrl,
      fotoMaterialUrl,
      recepcionCampoId: r.recepcion_campo_id ? String(r.recepcion_campo_id) : null,
      facturaVinculadaId: r.factura_vinculada_id ? String(r.factura_vinculada_id) : null,
    });
  }

  const facetObras = Array.from(new Map(viajes.map((v) => [v.proyectoId, { id: v.proyectoId, nombre: v.obra }])).values()).sort(
    (a, b) => a.nombre.localeCompare(b.nombre, 'es'),
  );
  const facetMateriales = Array.from(
    new Map(viajes.map((v) => [v.materialId, { id: v.materialId, nombre: v.material }])).values(),
  ).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const facetProveedores = Array.from(new Set(viajes.map((v) => v.proveedor).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'es'),
  );
  const facetPlacas = Array.from(new Set(viajes.map((v) => v.placa))).sort();

  return {
    rango,
    viajes,
    ...resumirViajesGranel(viajes),
    facetObras,
    facetMateriales,
    facetProveedores,
    facetPlacas,
  };
}

export function informeCamionesACsv(informe: InformeCamiones): string {
  const headers = ['Fecha', 'Obra', 'Almacén', 'Placa', 'Material', 'm3', 'Proveedor', 'Factura vinculada'];
  return filasACsv(
    headers,
    informe.viajes.map((v) => [
      v.fecha,
      v.obra,
      v.ubicacion,
      v.placa,
      v.material,
      v.m3,
      v.proveedor,
      v.facturaVinculadaId ? 'sí' : '',
    ]),
  );
}

export function informeCamionesSpreadsheetMl(informe: InformeCamiones): string {
  const escape = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cell = (v: string | number, header = false) => {
    const tag = header ? 'Cell ss:StyleID="Header"' : 'Cell';
    if (typeof v === 'number' && Number.isFinite(v)) {
      return `<${tag}><Data ss:Type="Number">${v}</Data></Cell>`;
    }
    return `<${tag}><Data ss:Type="String">${escape(String(v ?? ''))}</Data></Cell>`;
  };
  const header = ['Fecha', 'Obra', 'Almacén', 'Placa', 'Material', 'm3', 'Proveedor'];
  const rows = [
    `<Row>${header.map((h) => cell(h, true)).join('')}</Row>`,
    ...informe.viajes.map(
      (v) =>
        `<Row>${[
          cell(v.fecha),
          cell(v.obra),
          cell(v.ubicacion),
          cell(v.placa),
          cell(v.material),
          cell(v.m3),
          cell(v.proveedor),
        ].join('')}</Row>`,
    ),
  ].join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header"><Font ss:Bold="1"/></Style>
 </Styles>
 <Worksheet ss:Name="Camiones">
  <Table>${rows}</Table>
 </Worksheet>
</Workbook>`;
}
