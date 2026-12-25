import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { esTipoPapel, generarPapelTrabajo, TIPOS_PAPEL } from '@/lib/nomina/papelesTrabajo';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const BUCKET = 'rrhh-papeles-trabajo';

/** GET ?tipo=&mes=AAAA-MM&entidad_id=&formato=json|xlsx */
export async function GET(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const url = new URL(req.url);
  const tipo = url.searchParams.get('tipo') ?? 'seguro_social';
  const mes = url.searchParams.get('mes') ?? new Date().toISOString().slice(0, 7);
  if (!esTipoPapel(tipo)) return NextResponse.json({ error: 'Tipo de papel de trabajo inválido.' }, { status: 400 });
  if (!/^\d{4}-\d{2}$/.test(mes)) return NextResponse.json({ error: 'Mes inválido (AAAA-MM).' }, { status: 400 });
  try {
    const papel = await generarPapelTrabajo(admin.client, { tipo, mes, entidadId: url.searchParams.get('entidad_id') || null });
    if (papel.pago?.soporte_url) {
      const { data } = await admin.client.storage.from(BUCKET).createSignedUrl(String(papel.pago.soporte_url), 600);
      papel.pago = { ...papel.pago, soporte_enlace: data?.signedUrl ?? null };
    }
    if (url.searchParams.get('formato') === 'xlsx') {
      const cab = ['Trabajador', 'Cédula', 'Períodos', 'Base (Bs.)', 'Trabajador (Bs.)', 'Patrono (Bs.)', 'Total (Bs.)'];
      const aoa: Array<Array<string | number>> = [[TIPOS_PAPEL.find((t) => t.valor === tipo)?.etiqueta ?? tipo, mes], [], cab];
      for (const f of papel.filas) aoa.push([f.trabajador, f.cedula, f.semanas, f.base_ves, f.trabajador_ves, f.patronal_ves, f.total_ves]);
      const t = papel.totales;
      aoa.push(['Totales', '', '', t.base_ves, t.trabajador_ves, t.patronal_ves, t.total_ves]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Papel de trabajo');
      const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="papel-${tipo}-${mes}.xlsx"`,
        },
      });
    }
    const { data: ents } = await admin.client.from('ci_entidades').select('id, nombre').order('nombre');
    return NextResponse.json({ papel, tipos: TIPOS_PAPEL, entidades: ents ?? [] });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 });
  }
}

/** POST multipart: mes, tipo, entidad_id?, fecha_pago?, numero_planilla?, monto_ves?, soporte? (PDF ≤ 15 MB) */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Formulario inválido.' }, { status: 400 });
  }
  const mes = String(fd.get('mes') ?? '');
  const tipo = String(fd.get('tipo') ?? '');
  const entidadId = String(fd.get('entidad_id') ?? '') || null;
  if (!/^\d{4}-\d{2}$/.test(mes)) return NextResponse.json({ error: 'Mes inválido (AAAA-MM).' }, { status: 400 });
  if (!['seguro_social', 'paro_forzoso', 'faov', 'inces', 'pensiones', 'islr_sueldos'].includes(tipo)) {
    return NextResponse.json({ error: 'Este papel de trabajo no registra pago.' }, { status: 400 });
  }
  const fechaPago = String(fd.get('fecha_pago') ?? '').slice(0, 10);
  const fila: Record<string, unknown> = {
    entidad_id: entidadId,
    mes,
    tipo,
    fecha_pago: /^\d{4}-\d{2}-\d{2}$/.test(fechaPago) ? fechaPago : null,
    numero_planilla: String(fd.get('numero_planilla') ?? '').trim().slice(0, 80) || null,
    monto_ves: fd.get('monto_ves') ? Number(String(fd.get('monto_ves')).replace(',', '.')) || null : null,
    notas: String(fd.get('notas') ?? '').slice(0, 1000) || null,
    updated_at: new Date().toISOString(),
  };
  const soporte = fd.get('soporte');
  if (soporte && typeof soporte === 'object' && 'arrayBuffer' in soporte) {
    const file = soporte as File;
    if (file.size > 15 * 1024 * 1024) return NextResponse.json({ error: 'El soporte no puede pasar de 15 MB.' }, { status: 400 });
    if (file.size > 0) {
      if (file.type && file.type !== 'application/pdf') return NextResponse.json({ error: 'El soporte debe ser un PDF.' }, { status: 400 });
      const path = `${entidadId ?? 'todas'}/${mes}/${tipo}-${Date.now()}.pdf`;
      const { error } = await db.storage.from(BUCKET).upload(path, Buffer.from(await file.arrayBuffer()), {
        contentType: 'application/pdf',
        upsert: true,
      });
      if (error) return NextResponse.json({ error: `No se pudo subir el soporte: ${error.message}` }, { status: 500 });
      fila.soporte_url = path;
      fila.soporte_nombre = file.name.slice(0, 200);
    }
  }
  let q = db.from('rrhh_papeles_trabajo_pagos').select('id').eq('mes', mes).eq('tipo', tipo);
  q = entidadId ? q.eq('entidad_id', entidadId) : q.is('entidad_id', null);
  const { data: prev } = await q.maybeSingle();
  const { error } = prev
    ? await db.from('rrhh_papeles_trabajo_pagos').update(fila as never).eq('id', String((prev as { id: string }).id))
    : await db.from('rrhh_papeles_trabajo_pagos').insert(fila as never);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
