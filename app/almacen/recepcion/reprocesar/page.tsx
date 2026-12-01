'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, RefreshCw } from 'lucide-react';
import ReprocesarRecepcionesSinCompra from '@/components/almacen/ReprocesarRecepcionesSinCompra';
import { loadCatalogoProyectosApp } from '@/lib/proyectos/proyectosUnificados';
import { createClient } from '@/lib/supabase/client';

function Fallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0A0A0F] text-sm text-zinc-500">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF9500]" />
      Cargando recepciones sin compra…
    </div>
  );
}

function ReprocesarRecepcionesPageInner() {
  const supabase = useMemo(() => createClient(), []);
  const [proyectos, setProyectos] = useState<Array<{ id: string; nombre: string }>>([]);

  useEffect(() => {
    void loadCatalogoProyectosApp(supabase).then(({ proyectos: lista }) => {
      if (lista.length) setProyectos(lista.map((r) => ({ id: r.id, nombre: r.nombre })));
    });
  }, [supabase]);

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0A0A0F]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-4">
          <Link
            href="/almacen/recepcion"
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-bold text-zinc-300 hover:text-[#FF9500]"
          >
            <ArrowLeft className="h-4 w-4" />
            Recepción
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-black text-white">Reprocesar recepciones sin compra</h1>
            <p className="text-[11px] text-zinc-500">
              Crea la compra contable de recepciones de campo que quedaron con stock y sin cuadro.
            </p>
          </div>
          <RefreshCw className="h-7 w-7 text-[#FF9500]/80" aria-hidden />
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 pb-24">
        <ReprocesarRecepcionesSinCompra proyectos={proyectos} />
      </main>
    </div>
  );
}

export default function ReprocesarRecepcionesPage() {
  return (
    <Suspense fallback={<Fallback />}>
      <ReprocesarRecepcionesPageInner />
    </Suspense>
  );
}
