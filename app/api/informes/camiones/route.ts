import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { cargarInformeCamiones } from '@/lib/camiones-granel/cargarInformeCamiones';
import { todayIsoVenezuela, type PeriodoCompras } from '@/lib/contabilidad/comprasFiltros';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.id) {
    return NextResponse.json({ error: 'Debe iniciar sesión' }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const periodoRaw = (sp.get('periodo') || 'mes').toLowerCase();
  const periodo: PeriodoCompras =
    periodoRaw === 'dia' ||
    periodoRaw === 'semana' ||
    periodoRaw === 'mes' ||
    periodoRaw === 'rango' ||
    periodoRaw === 'todas'
      ? periodoRaw
      : 'mes';

  try {
    const data = await cargarInformeCamiones(supabase, {
      periodo,
      ref: sp.get('ref')?.trim() || todayIsoVenezuela(),
      desde: sp.get('desde')?.trim() || undefined,
      hasta: sp.get('hasta')?.trim() || undefined,
      proyectoId: sp.get('obra')?.trim() || null,
      materialId: sp.get('material')?.trim() || null,
      proveedor: sp.get('proveedor')?.trim() || null,
      placa: sp.get('placa')?.trim() || null,
    });
    return NextResponse.json({ ok: true, periodo, ...data });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Error al cargar informe de camiones';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
