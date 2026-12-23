import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { esFaltaMigracion, HINT_MIGRACION_429 } from '@/lib/nomina/liquidacionServer';

export const dynamic = 'force-dynamic';

/** GET — lista de tasas BCV de intereses sobre prestaciones por mes. */
export async function GET() {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const { data, error } = await admin.client
    .from('rrhh_tasas_interes_bcv')
    .select('*')
    .order('anio', { ascending: false })
    .order('mes', { ascending: false });
  if (error) {
    return NextResponse.json(
      { error: error.message, hint: esFaltaMigracion(error.message) ? HINT_MIGRACION_429 : undefined },
      { status: 500 },
    );
  }
  return NextResponse.json({ tasas: data ?? [] });
}

function leerFila(b: Record<string, unknown>): { fila?: Record<string, unknown>; error?: string } {
  const anio = Number(b.anio);
  const mes = Number(b.mes);
  const promedio = Number(String(b.tasa_promedio ?? '').replace(',', '.'));
  if (!Number.isInteger(anio) || anio < 1990 || anio > 2200) return { error: 'Año inválido.' };
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) return { error: 'Mes inválido (1 a 12).' };
  if (!Number.isFinite(promedio) || promedio < 0 || promedio > 1000) {
    return { error: 'Tasa promedio inválida (porcentaje anual, p. ej. 24,5).' };
  }
  const activaRaw = b.tasa_activa;
  const activa =
    activaRaw === null || activaRaw === undefined || activaRaw === ''
      ? null
      : Number(String(activaRaw).replace(',', '.'));
  if (activa !== null && (!Number.isFinite(activa) || activa < 0)) return { error: 'Tasa activa inválida.' };
  return {
    fila: {
      anio,
      mes,
      tasa_promedio: promedio,
      tasa_activa: activa,
      fuente: b.fuente ? String(b.fuente).slice(0, 200) : 'Carga manual (BCV)',
      notas: b.notas ? String(b.notas).slice(0, 1000) : null,
    },
  };
}

/** POST — agrega una tasa o actualiza la del mismo año/mes. */
export async function POST(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const { fila, error } = leerFila(b);
  if (error || !fila) return NextResponse.json({ error }, { status: 400 });
  const { error: eUp } = await admin.client
    .from('rrhh_tasas_interes_bcv')
    .upsert(fila as never, { onConflict: 'anio,mes' });
  if (eUp) return NextResponse.json({ error: eUp.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** PUT { id, ... } — edita una tasa existente. */
export async function PUT(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }
  const id = String(b.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta el id.' }, { status: 400 });
  const { fila, error } = leerFila(b);
  if (error || !fila) return NextResponse.json({ error }, { status: 400 });
  const { error: eUp } = await admin.client.from('rrhh_tasas_interes_bcv').update(fila as never).eq('id', id);
  if (eUp) return NextResponse.json({ error: eUp.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** DELETE ?id= — elimina una tasa. */
export async function DELETE(req: Request) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const id = (new URL(req.url).searchParams.get('id') ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Falta el id.' }, { status: 400 });
  const { error } = await admin.client.from('rrhh_tasas_interes_bcv').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
