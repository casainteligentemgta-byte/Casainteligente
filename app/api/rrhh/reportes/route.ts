import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { esTipoReporte, generarReporte, type FiltrosReporte } from '@/lib/nomina/reportesEtapa6';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

function fecha(v: string | null): string | null {
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

function csvEscape(v: unknown): string {
  const s = v == null ? '' : String(v);
  return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/** GET ?tipo=&entidad_id=&proyecto_id=&desde=&hasta=&periodo=&formato=json|csv|xlsx */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const url = new URL(req.url);
  const tipo = url.searchParams.get('tipo') ?? 'nomina';
  if (!esTipoReporte(tipo)) return NextResponse.json({ error: 'Tipo de reporte inválido' }, { status: 400 });
  const f: FiltrosReporte = {
    tipo,
    entidadId: url.searchParams.get('entidad_id') || null,
    proyectoId: url.searchParams.get('proyecto_id') || null,
    desde: fecha(url.searchParams.get('desde')),
    hasta: fecha(url.searchParams.get('hasta')),
    periodo: fecha(url.searchParams.get('periodo')),
  };
  const formato = url.searchParams.get('formato') ?? 'json';
  try {
    const rep = await generarReporte(admin.client, f);
    if (formato === 'csv') {
      const lineas = [rep.columnas.map((c) => csvEscape(c.titulo)).join(';')];
      for (const fila of rep.filas) lineas.push(rep.columnas.map((c) => csvEscape(fila[c.clave])).join(';'));
      lineas.push(rep.columnas.map((c, i) => (i === 0 ? 'Totales' : csvEscape(rep.totales[c.clave] ?? ''))).join(';'));
      return new NextResponse('\ufeff' + lineas.join('\r\n'), {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="reporte-${tipo}.csv"`,
          'Cache-Control': 'private, no-store',
        },
      });
    }
    if (formato === 'xlsx') {
      const aoa: unknown[][] = [[rep.titulo], []];
      aoa.push(rep.columnas.map((c) => c.titulo));
      for (const fila of rep.filas) aoa.push(rep.columnas.map((c) => fila[c.clave] ?? ''));
      aoa.push(rep.columnas.map((c, i) => (i === 0 ? 'Totales' : rep.totales[c.clave] ?? '')));
      aoa.push([]);
      for (const nta of rep.notas) aoa.push([nta]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Reporte');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="reporte-${tipo}.xlsx"`,
          'Cache-Control': 'private, no-store',
        },
      });
    }
    const [{ data: ents }, { data: pros }] = await Promise.all([
      admin.client.from('ci_entidades').select('id, nombre').order('nombre'),
      admin.client.from('ci_proyectos').select('id, nombre, entidad_id').order('nombre'),
    ]);
    const { data: periodos } = await admin.client
      .from('ci_nomina_obra_periodos')
      .select('semana_inicio')
      .order('semana_inicio', { ascending: false })
      .limit(500);
    const semanas = Array.from(new Set(((periodos ?? []) as Array<{ semana_inicio: string }>).map((p) => p.semana_inicio)));
    return NextResponse.json({ reporte: rep, entidades: ents ?? [], proyectos: pros ?? [], periodos: semanas });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error al generar el reporte' }, { status: 500 });
  }
}
