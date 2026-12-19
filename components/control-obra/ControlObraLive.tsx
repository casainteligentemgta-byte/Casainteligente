'use client';

import Link from 'next/link';
import ControlObraMobile from '@/components/control-obra/ControlObraMobile';
import { useControlObraLive } from '@/hooks/useControlObraLive';
import type { UpsertMedicionesClient } from '@/lib/control-obra/colaMedicionesOffline';

export default function ControlObraLive({ obraId }: { obraId: string }) {
  const live = useControlObraLive(obraId);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const enlace = live.obra ? `${origin}/control-obra/publico/${live.obra.token_publico}` : undefined;

  if (live.loading && !live.obra) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--bg-primary)] text-[13px] text-[var(--label-secondary)]">
        Cargando obra…
      </div>
    );
  }

  if (live.error || !live.obra) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 bg-[var(--bg-primary)] px-6 text-center">
        <p className="text-sm font-semibold text-[var(--label-primary)]">
          {live.error?.mensaje ?? 'No se encontró esa obra.'}
        </p>
        {live.error?.migracionPendiente ? (
          <p className="text-[12px] text-[var(--label-secondary)]">
            Aplique 423_control_obra_ejecucion.sql y 424_control_obra_muestra.sql en el SQL Editor.
          </p>
        ) : null}
        <Link href="/control-obra" className="text-[13px] font-medium text-[var(--ios-blue)]">
          Volver al listado
        </Link>
      </div>
    );
  }

  return (
    <ControlObraMobile
      modo="live"
      obra={live.obra}
      partidas={live.partidas}
      mediciones={live.mediciones}
      fotos={live.fotos}
      parteHoy={live.parteHoy}
      supabase={(live.supabase ?? undefined) as UpsertMedicionesClient | undefined}
      onRefresh={live.refresh}
      onGuardarParte={live.guardarParte}
      onSubirFoto={live.subirFoto}
      onGuardarPartida={live.guardarPartida}
      onAprobarMuestra={live.obra.es_muestra ? live.aprobarMuestra : undefined}
      enlacePublico={enlace}
    />
  );
}
