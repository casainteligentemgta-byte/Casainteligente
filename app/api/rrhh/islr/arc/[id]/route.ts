import { NextResponse } from 'next/server';
import { requireAlgunPermisoWebO503 } from '@/lib/rrhh/asistencia/accesoWeb';
import { supabaseAdminForRoute } from '@/lib/talento/supabase-admin';
import { roundHalfUp2 } from '@/lib/nomina/redondeoBcv';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string } };

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

function bs(v: number): string {
  return v.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * GET ?anio= — comprobante anual de retenciones de ISLR (AR-C) del trabajador, en HTML imprimible.
 * Suma las nóminas de obra y de oficina guardadas del año (aprobadas o pagadas).
 */
export async function GET(req: Request, { params }: Ctx) {
  const acceso = await requireAlgunPermisoWebO503(['equipo.gestionar']);
  if (!acceso.ok) return acceso.response;
  const admin = supabaseAdminForRoute();
  if (!admin.ok) return admin.response;
  const db = admin.client;
  const empleadoId = String(params.id ?? '').trim();
  const anio = Number(new URL(req.url).searchParams.get('anio')) || new Date().getFullYear();
  if (!empleadoId) return NextResponse.json({ error: 'Falta el trabajador.' }, { status: 400 });

  const { data: emp } = await db
    .from('ci_empleados')
    .select('id, nombre_completo, cedula, documento, entidad_id')
    .eq('id', empleadoId)
    .maybeSingle();
  if (!emp) return NextResponse.json({ error: 'Trabajador no encontrado.' }, { status: 404 });
  const e = emp as { nombre_completo: string | null; cedula: string | null; documento: string | null; entidad_id: string | null };

  const desde = `${anio}-01-01`;
  const hasta = `${anio}-12-31`;
  type Mes = { pagado: number; retenido: number };
  const meses: Mes[] = Array.from({ length: 12 }, () => ({ pagado: 0, retenido: 0 }));
  let entidadId: string | null = e.entidad_id ?? null;

  // Obra
  const { data: itemsObra } = await db
    .from('ci_nomina_obra_items')
    .select('tipo, snapshot, periodo_id')
    .eq('empleado_id', empleadoId)
    .eq('tipo', 'semanal');
  const perIds = Array.from(new Set(((itemsObra ?? []) as Array<{ periodo_id: string }>).map((i) => String(i.periodo_id))));
  const periodos = new Map<string, { semana_fin: string; estado: string; proyecto_id: string }>();
  if (perIds.length) {
    const { data: ps } = await db
      .from('ci_nomina_obra_periodos')
      .select('id, semana_fin, estado, proyecto_id')
      .in('id', perIds)
      .gte('semana_fin', desde)
      .lte('semana_fin', hasta);
    for (const p of (ps ?? []) as Array<{ id: string; semana_fin: string; estado: string; proyecto_id: string }>) {
      periodos.set(String(p.id), p);
    }
  }
  for (const it of (itemsObra ?? []) as Array<{ snapshot: Record<string, unknown> | null; periodo_id: string }>) {
    const p = periodos.get(String(it.periodo_id));
    if (!p || !['aprobado', 'pagado'].includes(String(p.estado))) continue;
    const m = Number(String(p.semana_fin).slice(5, 7)) - 1;
    const s = (it.snapshot ?? {}) as Record<string, unknown>;
    const ded = (s.deducciones ?? {}) as Record<string, unknown>;
    meses[m].pagado += n(s.asignacionesSalarialesVes ?? ded.salarioNormalVes);
    meses[m].retenido += n(ded.islrVes);
  }

  // Oficina
  const { data: itemsOf } = await db
    .from('rrhh_nomina_oficina_items')
    .select('snapshot, salario_periodo_ves, periodo_id')
    .eq('empleado_id', empleadoId);
  const ofIds = Array.from(new Set(((itemsOf ?? []) as Array<{ periodo_id: string }>).map((i) => String(i.periodo_id))));
  const perOf = new Map<string, { fecha_pago: string; estado: string; entidad_id: string | null }>();
  if (ofIds.length) {
    const { data: ps } = await db
      .from('rrhh_nomina_oficina_periodos')
      .select('id, fecha_pago, estado, entidad_id')
      .in('id', ofIds)
      .gte('fecha_pago', desde)
      .lte('fecha_pago', hasta);
    for (const p of (ps ?? []) as Array<{ id: string; fecha_pago: string; estado: string; entidad_id: string | null }>) {
      perOf.set(String(p.id), p);
    }
  }
  for (const it of (itemsOf ?? []) as Array<{ snapshot: Record<string, unknown> | null; salario_periodo_ves: unknown; periodo_id: string }>) {
    const p = perOf.get(String(it.periodo_id));
    if (!p || !['aprobado', 'pagado'].includes(String(p.estado))) continue;
    if (!entidadId && p.entidad_id) entidadId = p.entidad_id;
    const m = Number(String(p.fecha_pago).slice(5, 7)) - 1;
    const f = (it.snapshot ?? {}) as Record<string, unknown>;
    const c = (f.calculo ?? {}) as Record<string, unknown>;
    const ded = (c.deducciones ?? {}) as Record<string, unknown>;
    meses[m].pagado += n(c.salarioPeriodoVes ?? it.salario_periodo_ves);
    meses[m].retenido += n(ded.islrVes);
  }

  let entidad: { nombre?: string; rif?: string | null } | null = null;
  if (entidadId) {
    const { data } = await db.from('ci_entidades').select('nombre, rif').eq('id', entidadId).maybeSingle();
    entidad = (data as { nombre?: string; rif?: string | null } | null) ?? null;
  }
  const { data: ari } = await db
    .from('rrhh_islr_ari_trabajador')
    .select('porcentaje_retencion')
    .eq('empleado_id', empleadoId)
    .eq('anio', anio)
    .maybeSingle();
  const pct = (ari as { porcentaje_retencion?: number | null } | null)?.porcentaje_retencion;

  const nombresMes = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const totalPagado = roundHalfUp2(meses.reduce((a, m) => a + m.pagado, 0));
  const totalRet = roundHalfUp2(meses.reduce((a, m) => a + m.retenido, 0));
  let acumP = 0;
  let acumR = 0;
  const filas = meses
    .map((m, i) => {
      acumP += m.pagado;
      acumR += m.retenido;
      return `<tr><td>${nombresMes[i]}</td><td class="n">${bs(m.pagado)}</td><td class="n">${bs(acumP)}</td><td class="n">${bs(m.retenido)}</td><td class="n">${bs(acumR)}</td></tr>`;
    })
    .join('');

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Comprobante AR-C ${anio}</title>
<style>body{font-family:Arial,sans-serif;color:#111;margin:32px;font-size:13px}h1{font-size:18px;margin:0 0 4px}table{border-collapse:collapse;width:100%;margin-top:16px}td,th{border:1px solid #999;padding:5px 8px}th{background:#eee}.n{text-align:right}.muted{color:#555}button{margin-top:16px;padding:8px 14px}@media print{button{display:none}}</style></head>
<body>
<h1>Comprobante de retención de ISLR — AR-C</h1>
<p class="muted">Ejercicio ${anio} · Sueldos, salarios y demás remuneraciones similares</p>
<p><b>Agente de retención:</b> ${esc(entidad?.nombre ?? 'Entidad de trabajo')} ${entidad?.rif ? '· RIF ' + esc(entidad.rif) : ''}<br>
<b>Beneficiario:</b> ${esc(e.nombre_completo ?? '')} · C.I. ${esc(e.cedula ?? e.documento ?? '')}<br>
<b>Porcentaje de retención (AR-I):</b> ${pct != null ? esc(String(pct).replace('.', ',')) + ' %' : 'sin AR-I registrado'}</p>
<table><thead><tr><th>Mes</th><th>Remuneración pagada (Bs.)</th><th>Pagado acumulado (Bs.)</th><th>Impuesto retenido (Bs.)</th><th>Retenido acumulado (Bs.)</th></tr></thead>
<tbody>${filas}</tbody>
<tfoot><tr><th>Total ${anio}</th><th class="n">${bs(totalPagado)}</th><th></th><th class="n">${bs(totalRet)}</th><th></th></tr></tfoot></table>
<p class="muted">Incluye las nóminas aprobadas o pagadas del año. La remuneración es el salario normal del período, sin cestaticket.</p>
<button onclick="window.print()">Imprimir / guardar PDF</button>
</body></html>`;
  return new NextResponse(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
}
