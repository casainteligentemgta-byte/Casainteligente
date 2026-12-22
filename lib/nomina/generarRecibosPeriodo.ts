import { randomUUID } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ResultadoNominaCompleta } from '@/lib/nomina/calcularNominaCompleta';
import { esResultadoCompleto, TOKEN_RECIBO_TTL_MS } from '@/lib/nomina/reciboMeta';

export type ReciboGenerado = {
  id: string;
  empleado_id: string;
  estado: string;
  token: string;
  token_expires_at: string;
  neto_usd: number;
  neto_ves: number;
};

/**
 * Crea o actualiza recibos de un periodo aprobado.
 * No regenera token si el recibo ya está firmado.
 */
export async function generarRecibosDelPeriodo(
  db: SupabaseClient,
  periodoId: string,
): Promise<ReciboGenerado[]> {
  const { data: items, error } = await db
    .from('ci_nomina_obra_items')
    .select('id, empleado_id, tipo, snapshot, neto_usd, neto_ves, total_usd, total_ves')
    .eq('periodo_id', periodoId)
    .eq('tipo', 'semanal');
  if (error) throw new Error(error.message);

  const { data: previos } = await db
    .from('ci_nomina_obra_recibos')
    .select('id, empleado_id, estado, token, token_expires_at, neto_usd, neto_ves')
    .eq('periodo_id', periodoId);
  const porEmp = new Map(
    ((previos ?? []) as ReciboGenerado[]).map((r) => [r.empleado_id, r]),
  );

  const out: ReciboGenerado[] = [];
  const ahora = Date.now();
  for (const raw of items ?? []) {
    const it = raw as {
      id: string;
      empleado_id: string;
      snapshot?: unknown;
      neto_usd?: number;
      neto_ves?: number;
      total_usd?: number;
      total_ves?: number;
    };
    const snap = it.snapshot;
    const completo = esResultadoCompleto(snap) ? (snap as ResultadoNominaCompleta) : null;
    const netoUsd = Number(completo?.netoUsd ?? it.neto_usd ?? it.total_usd ?? 0);
    const netoVes = Number(completo?.netoVes ?? it.neto_ves ?? it.total_ves ?? 0);
    const prev = porEmp.get(it.empleado_id);
    const firmado = prev?.estado === 'firmado';
    const token = firmado && prev?.token ? prev.token : randomUUID();
    const expires = firmado && prev?.token_expires_at
      ? prev.token_expires_at
      : new Date(ahora + TOKEN_RECIBO_TTL_MS).toISOString();
    const { data: row, error: eUp } = await db
      .from('ci_nomina_obra_recibos')
      .upsert(
        {
          periodo_id: periodoId,
          item_id: it.id,
          empleado_id: it.empleado_id,
          estado: firmado ? 'firmado' : prev?.estado === 'observado' ? 'observado' : prev?.estado === 'enviado' || prev?.estado === 'visto' ? prev.estado : 'generado',
          token,
          token_expires_at: expires,
          snapshot: completo ?? snap ?? {},
          neto_usd: netoUsd,
          neto_ves: netoVes,
        },
        { onConflict: 'periodo_id,empleado_id' },
      )
      .select('id, empleado_id, estado, token, token_expires_at, neto_usd, neto_ves')
      .single();
    if (eUp || !row) throw new Error(eUp?.message ?? 'No se pudo generar el recibo.');
    out.push(row as ReciboGenerado);
  }
  return out;
}
