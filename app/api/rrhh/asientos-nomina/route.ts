import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { listarAsientos, sincronizarAsientos } from '@/lib/nomina/asientoNominaServer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const fecha = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

/** GET ?entidad_id=&desde=&hasta=&formato=json|csv|xlsx — asientos de nómina (sincroniza antes los de nóminas aprobadas). */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const url = new URL(req.url);
  const f = {
    entidadId: url.searchParams.get('entidad_id') || null,
    desde: fecha(url.searchParams.get('desde')),
    hasta: fecha(url.searchParams.get('hasta')),
  };
  const formato = url.searchParams.get('formato') ?? 'json';
  try {
    let aviso: string | null = null;
    try {
      await sincronizarAsientos(admin.client);
    } catch (e) {
      aviso = e instanceof Error ? e.message : 'No se pudieron generar los asientos.';
    }
    const asientos = aviso ? [] : await listarAsientos(admin.client, f);
    if (formato === 'csv' || formato === 'xlsx') {
      const filas: Array<Array<string | number>> = [];
      for (const a of asientos) {
        for (const l of a.lineas) {
          filas.push([
            a.numero ?? '',
            a.tipo === 'pago' ? 'Pago' : 'Aprobación',
            a.fecha,
            a.entidad_nombre ?? '',
            a.descripcion,
            l.cuenta,
            l.nombre,
            l.debe || '',
            l.haber || '',
          ]);
        }
      }
      const cab = ['Asiento', 'Tipo', 'Fecha', 'Entidad', 'Descripción', 'Cuenta', 'Nombre de la cuenta', 'Debe (Bs.)', 'Haber (Bs.)'];
      if (formato === 'csv') {
        const esc = (v: unknown) => {
          const s = v == null ? '' : String(v);
          return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        };
        const txt = [cab, ...filas].map((r) => r.map(esc).join(';')).join('\r\n');
        return new NextResponse('\ufeff' + txt, {
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="asientos-nomina.csv"',
          },
        });
      }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cab, ...filas]), 'Asientos');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="asientos-nomina.xlsx"',
        },
      });
    }
    const [{ data: ents }, pagosRes] = await Promise.all([
      admin.client.from('ci_entidades').select('id, nombre').order('nombre'),
      admin.client.from('rrhh_pagos_nomina').select('origen, periodo_id, fecha_pago, instrumento, referencia, monto_ves'),
    ]);
    return NextResponse.json({ asientos, entidades: ents ?? [], pagos: pagosRes.data ?? [], aviso });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}
