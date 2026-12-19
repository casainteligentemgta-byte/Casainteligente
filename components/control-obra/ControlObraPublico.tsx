'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import ControlObraMobile from '@/components/control-obra/ControlObraMobile';
import { conTimeout, mapearObra, mapearPartida, mensajeErrorControlObra } from '@/lib/control-obra/mapearFilas';
import type { ObraControl, PartidaControl } from '@/lib/control-obra/tipos';

export default function ControlObraPublico({ token }: { token: string }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [obra, setObra] = useState<ObraControl | null>(null);
  const [partidas, setPartidas] = useState<PartidaControl[]>([]);

  useEffect(() => {
    let cancel = false;
    async function load() {
      try {
        const supabase = createClient();
        const { data, error: rpcErr } = await conTimeout(
          supabase.rpc('control_obra_por_token', { p_token: token }),
        );
        if (rpcErr) {
          setError(mensajeErrorControlObra(rpcErr.message));
          setLoading(false);
          return;
        }
        if (!data) {
          setError('Este enlace no corresponde a ninguna obra.');
          setLoading(false);
          return;
        }
        const payload = data as { obra?: Record<string, unknown>; partidas?: Record<string, unknown>[] };
        const mapped = mapearObra(payload.obra);
        if (!mapped) {
          setError('Este enlace no corresponde a ninguna obra.');
          setLoading(false);
          return;
        }
        if (cancel) return;
        setObra(mapped);
        setPartidas((payload.partidas ?? []).map(mapearPartida));
      } catch (e) {
        if (!cancel) setError(mensajeErrorControlObra(e instanceof Error ? e.message : undefined));
      } finally {
        if (!cancel) setLoading(false);
      }
    }
    void load();
    return () => {
      cancel = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-[var(--bg-primary)] text-[13px] text-[var(--label-secondary)]">
        Cargando muestra…
      </div>
    );
  }

  if (error || !obra) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 bg-[var(--bg-primary)] px-6 text-center">
        <p className="text-sm font-semibold">{error ?? 'No encontrado'}</p>
        <Link href="/muestra-control-obra" className="text-[13px] text-[var(--ios-blue)]">
          Pedir una muestra
        </Link>
      </div>
    );
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="flex min-h-[100dvh] justify-center bg-black">
      <div className="relative h-[100dvh] w-full max-w-[430px] min-w-0 overflow-hidden shadow-2xl">
        <ControlObraMobile
          modo="publico"
          rolInicial="direccion"
          tabInicial="direccion"
          obra={obra}
          partidas={partidas}
          mediciones={[]}
          enlacePublico={`${origin}/control-obra/publico/${token}`}
        />
      </div>
    </div>
  );
}
